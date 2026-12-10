import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { decodeWaitCursor } from "../src/core/wait-cursor.ts";
import { builtinPresetsDir } from "../src/server/paths.ts";
import { connectClient, makeFixture, parse, samplePlaybook, writePlaybook, type ToolResult } from "./helpers.ts";

let fx: ReturnType<typeof makeFixture>;
let mcp: Awaited<ReturnType<typeof connectClient>>;

beforeEach(async () => {
  fx = makeFixture();
  mcp = await connectClient(fx.ctx);
});

afterEach(async () => {
  await mcp.close();
  fs.rmSync(fx.root, { recursive: true, force: true });
});

const open = async (extra: Record<string, unknown> = {}) =>
  parse(await mcp.call("open_review", { title: "Launch teaser", videoPath: fx.video, ...extra }));

describe("tool registry", () => {
  it("exposes the review and preset tools", async () => {
    const { tools } = await mcp.client.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual(
      [
        "add_version",
        "get_feedback",
        "get_playbook",
        "get_preset",
        "get_selected_playbook",
        "get_selected_preset",
        "get_version",
        "list_playbooks",
        "list_presets",
        "list_reviews",
        "list_share_links",
        "open_picker",
        "open_review",
        "resolve_comments",
        "share_project",
        "wait_for_feedback",
        "wait_for_pick",
      ].sort(),
    );
  });

  it("remembers which harness connected", () => {
    expect(fx.store.getState().agent?.name).toBe("test");
  });
});

describe("open_review", () => {
  it("creates a review and returns its URL", async () => {
    const res = await open();
    expect(res.reviewId).toMatch(/^rev_/);
    expect(res.url).toBe(`http://localhost:2400/review/${res.reviewId}`);
    expect(res.version).toBe(1);
    expect(res.created).toBe(true);
    const review = fx.store.getReview(res.reviewId);
    expect(review.versions[0].videoSnapshot).toBe("v1.mp4");
  });

  it("ignores compositionDir from agents with an older skill and plays the render", async () => {
    const res = await open({ compositionDir: fx.compositionDir });
    expect(res.version).toBe(1);
    expect(fx.store.getReview(res.reviewId).versions[0]).not.toHaveProperty("compositionDir");
    const only = await mcp.call("open_review", { title: "No render", compositionDir: fx.compositionDir });
    expect(only.isError).toBe(true);
    expect(only.content[0].text).toContain("videoPath");
  });

  it("is idempotent for identical media, and adds a version once feedback was sent", async () => {
    const first = await open();
    const again = await open();
    expect(again.reviewId).toBe(first.reviewId);
    expect(again.version).toBe(1);

    fx.store.addComment(first.reviewId, { time: 1, text: "Tighten the intro" });
    fx.store.submit(first.reviewId);
    const v2 = await open({ note: "Tighter intro" });
    expect(v2.reviewId).toBe(first.reviewId);
    expect(v2.version).toBe(2);
    expect(v2.created).toBe(false);
    const review = fx.store.getReview(first.reviewId);
    expect(review.comments.filter((c) => c.version === 2)).toHaveLength(0);
  });

  it("rejects missing media", async () => {
    const res = await mcp.call("open_review", { videoPath: path.join(fx.root, "nope.mp4") });
    expect(res.isError).toBe(true);
    expect(res.content[0].text).toContain("does not exist");
    const none = await mcp.call("open_review", { title: "x" });
    expect(none.isError).toBe(true);
  });
});

describe("wait_for_feedback", () => {
  it("returns waiting with a cursor when nothing is sent before the timeout", async () => {
    const { reviewId } = await open();
    const started = Date.now();
    const res = parse(await mcp.call("wait_for_feedback", { reviewId, timeoutSeconds: 1 }));
    expect(res.status).toBe("waiting");
    expect(Date.now() - started).toBeGreaterThanOrEqual(950);
    // Still "listening" through the gap until the agent's next call.
    expect(fx.store.agentListening(reviewId)).toBe(true);
  });

  it("gives the agent a spoken comment's transcript and one frame per pointing phrase", async () => {
    const { reviewId } = await open();
    const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xd9]);
    const c = fx.store.addComment(reviewId, {
      time: 1.3,
      x: 0.2,
      y: 0.3,
      text: "This logo is too small. And over here the subtitle needs contrast.",
      voice: {
        status: "transcribed",
        duration: 6,
        points: [
          { phrase: "This", at: 0.5, time: 1.3, x: 0.2, y: 0.3 },
          { phrase: "over here", at: 3.7, time: 4.2, drawn: true },
        ],
      },
    });
    fx.store.saveThumbnail(reviewId, c.id, jpeg);
    fx.store.saveThumbnail(reviewId, c.id, jpeg, 0);
    fx.store.saveThumbnail(reviewId, c.id, jpeg, 1);
    fx.store.submit(reviewId, "");

    const result = await mcp.call("wait_for_feedback", { reviewId, timeoutSeconds: 5 });
    const payload = parse(result);
    expect(payload.comments).toHaveLength(1);
    expect(payload.comments[0].voice.points).toHaveLength(2);
    expect(payload.comments[0].voice.points[1]).toMatchObject({ phrase: "over here", at: "0:04.20", drawn: true });
    const images = result.content.filter((x) => x.type === "image");
    expect(images).toHaveLength(2);
    const labels = result.content.filter((x) => x.type === "text" && x.text?.startsWith("Frame for “"));
    expect(labels.map((x) => x.text)).toEqual([expect.stringContaining("“This”"), expect.stringContaining("“over here”")]);
    const prompt = result.content[1].text!;
    expect(prompt).toContain("Spoken comment (6s)");
    expect(prompt).toContain("“This”");
  });

  it("resumes from the cursor of the last waiting result", async () => {
    const { reviewId } = await open();
    const first = parse(await mcp.call("wait_for_feedback", { reviewId, timeoutSeconds: 1 }));
    expect(first.cursor).toMatch(/^wf1\./);
    expect(decodeWaitCursor(first.cursor, reviewId)).toMatchObject({ r: reviewId, n: 1 });
    const second = parse(await mcp.call("wait_for_feedback", { reviewId, cursor: first.cursor, timeoutSeconds: 1 }));
    expect(second.status).toBe("waiting");
    expect(decodeWaitCursor(second.cursor, reviewId)).toMatchObject({ n: 2, s: decodeWaitCursor(first.cursor, reviewId)!.s });
    expect(second.waitedSeconds).toBeGreaterThanOrEqual(1);
  });

  it("starts over when the cursor is junk or from another project", async () => {
    const { reviewId } = await open();
    const res = parse(await mcp.call("wait_for_feedback", { reviewId, cursor: "nonsense", timeoutSeconds: 1 }));
    expect(res.status).toBe("waiting");
    expect(decodeWaitCursor(res.cursor, reviewId)).toMatchObject({ n: 1 });
    expect(decodeWaitCursor(res.cursor, "rev_other")).toBeUndefined();
  });

  it("unblocks as soon as the user presses Send, with comments, pins and frames", async () => {
    const { reviewId } = await open();
    const pin = fx.store.addComment(reviewId, { time: 2.23, x: 0.85, y: 0.42, text: "Make this block a circle" });
    fx.store.saveThumbnail(reviewId, pin.id, Buffer.from([0xff, 0xd8, 0xff, 0xd9]));
    fx.store.addComment(reviewId, { time: 3, endTime: 5.4, text: "Hold each column longer" });

    const waiting = mcp.call("wait_for_feedback", { reviewId, timeoutSeconds: 5 });
    await new Promise((r) => setTimeout(r, 150));
    expect(fx.store.agentListening(reviewId)).toBe(true);
    fx.store.submit(reviewId, "Keep the grid");

    const result = await waiting;
    const payload = parse(result);
    expect(payload.status).toBe("feedback");
    expect(payload.message).toBe("Keep the grid");
    expect(payload.comments).toHaveLength(2);
    const circle = payload.comments.find((c: { text: string }) => c.text.startsWith("Make"));
    expect(circle.at).toBe("0:02.23");
    expect(circle.position.description).toContain("right");
    expect(circle.thumbnailPath).toMatch(/\.jpg$/);
    const range = payload.comments.find((c: { kind: string }) => c.kind === "range");
    expect(range.at).toBe("0:03.00–0:05.40");
    expect(result.content.some((c) => c.type === "image" && c.mimeType === "image/jpeg")).toBe(true);
    const prompt = result.content[1].text!;
    expect(prompt).toContain("**[0:02.23]** Make this block a circle");
    expect(prompt).toContain("  - Frame with pin: ");
    expect(result.content.some((c) => c.type === "text" && c.text?.startsWith(`Frame (pin marked) for comment ${pin.id}`))).toBe(true);

    // Delivered batches are not returned twice.
    const next = parse(await mcp.call("wait_for_feedback", { reviewId, timeoutSeconds: 1 }));
    expect(next.status).toBe("waiting");
  });

  it("quotes what was said when the version has a transcript", async () => {
    const transcriptPath = path.join(fx.root, "v1.srt");
    fs.writeFileSync(transcriptPath, "1\n00:00:00,000 --> 00:00:02,000\nWelcome to the launch.\n\n2\n00:00:03,000 --> 00:00:04,000\nShip it.\n");
    const { reviewId } = await open({ transcriptPath });
    fx.store.addComment(reviewId, { time: 0.1, endTime: 1.9, text: "Say it warmer" });
    fx.store.addComment(reviewId, { time: 3.5, text: "Too fast" });
    fx.store.submit(reviewId);
    const result = await mcp.call("wait_for_feedback", { reviewId, timeoutSeconds: 1 });
    const { comments } = parse(result);
    expect(comments.find((c: { text: string }) => c.text === "Say it warmer").spoken).toBe("Welcome to the launch.");
    expect(comments.find((c: { text: string }) => c.text === "Too fast").spokenAround).toBe("Ship it.");
    expect(result.content[1].text).toContain("  - Spoken in this range: “Welcome to the launch.”");
  });

  it("hands the agent a wording change made in the transcript", async () => {
    const transcriptPath = path.join(fx.root, "v1.srt");
    fs.writeFileSync(transcriptPath, "1\n00:00:00,000 --> 00:00:02,000\nWelcome to the launch.\n");
    const { reviewId } = await open({ transcriptPath });
    const edit = fx.store.addComment(reviewId, {
      time: 0.1,
      endTime: 1.9,
      text: "Say “Welcome to the show.” instead of “Welcome to the launch.”.",
      wordEdit: { original: " Welcome to the launch. ", replacement: "Welcome to the show." },
    });
    expect(edit.wordEdit).toEqual({ original: "Welcome to the launch.", replacement: "Welcome to the show." });
    // Unchanged words, or a change without a range, carry no wording change.
    expect(fx.store.addComment(reviewId, { time: 0.1, endTime: 1.9, text: "Same", wordEdit: { original: "a", replacement: "a" } }).wordEdit).toBeUndefined();
    expect(fx.store.addComment(reviewId, { time: 0.1, text: "Point", wordEdit: { original: "a", replacement: "b" } }).wordEdit).toBeUndefined();
    fx.store.addComment(reviewId, { time: 0.1, endTime: 1.0, text: "Cut", wordEdit: { original: "Welcome", replacement: "" } });
    fx.store.submit(reviewId);
    const result = await mcp.call("wait_for_feedback", { reviewId, timeoutSeconds: 1 });
    const { comments } = parse(result);
    expect(result.content[1].text).toContain("  - Wording change, made in the transcript. Cut “Welcome” from the script");
    expect(comments.find((c: { id: string }) => c.id === edit.id).wordEdit).toEqual({ original: "Welcome to the launch.", replacement: "Welcome to the show." });
    const prompt = result.content[1].text!;
    expect(prompt).toContain("  - Wording change, made in the transcript. Replace “Welcome to the launch.” with “Welcome to the show.”");
  });

  it("returns immediately when feedback was sent before the agent started waiting", async () => {
    const { reviewId } = await open();
    fx.store.addComment(reviewId, { time: 0.5, text: "Logo is too small" });
    fx.store.submit(reviewId);
    const started = Date.now();
    const payload = parse(await mcp.call("wait_for_feedback", { reviewId, timeoutSeconds: 5 }));
    expect(payload.status).toBe("feedback");
    expect(Date.now() - started).toBeLessThan(1000);
  });

  it("sends progress notifications while blocked", async () => {
    const { reviewId } = await open();
    const progress: number[] = [];
    const res = (await mcp.call("wait_for_feedback", { reviewId, timeoutSeconds: 1 }, { onprogress: (p) => progress.push(p.progress) })) as ToolResult;
    expect(parse(res).status).toBe("waiting");
    expect(progress.length).toBeGreaterThan(0);
  });

  it("errors for unknown reviews", async () => {
    const res = await mcp.call("wait_for_feedback", { reviewId: "rev_missing" });
    expect(res.isError).toBe(true);
  });
});

describe("versions are rounds", () => {
  it("Send locks the version: no new, edited or deleted comments until the next version", async () => {
    const { reviewId } = await open();
    const c = fx.store.addComment(reviewId, { time: 1, text: "First" });
    fx.store.submit(reviewId);
    expect(fx.store.getReview(reviewId).versions[0].sentAt).toBeDefined();
    expect(() => fx.store.addComment(reviewId, { time: 2, text: "Late" })).toThrow(/already sent/);
    expect(() => fx.store.updateComment(reviewId, c.id, { text: "Edited" })).toThrow(/already sent/);
    expect(() => fx.store.deleteComment(reviewId, c.id)).toThrow(/already sent/);
    expect(() => fx.store.submit(reviewId)).toThrow(/already sent/);

    await mcp.call("add_version", { reviewId, videoPath: fx.video, note: "Fixed" });
    const next = fx.store.addComment(reviewId, { time: 1, text: "Round two" });
    expect(next.version).toBe(2);
    expect(() => fx.store.addComment(reviewId, { version: 1, time: 1, text: "Old" })).toThrow(/not the latest/);
  });

  it("reopening before the agent picks it up withdraws the round", async () => {
    const { reviewId } = await open();
    const c = fx.store.addComment(reviewId, { time: 1, text: "First" });
    fx.store.submit(reviewId);
    expect(fx.store.reopen(reviewId).wasDelivered).toBe(false);
    const review = fx.store.getReview(reviewId);
    expect(review.versions[0].sentAt).toBeUndefined();
    expect(review.batches).toHaveLength(0);
    fx.store.updateComment(reviewId, c.id, { text: "Edited" });
    fx.store.submit(reviewId);
    const payload = parse(await mcp.call("wait_for_feedback", { reviewId, timeoutSeconds: 1 }));
    expect(payload.revised).toBeUndefined();
    expect(payload.comments.map((x: { text: string }) => x.text)).toEqual(["Edited"]);
  });

  it("reopening after delivery sends a revised list that replaces the old one", async () => {
    const { reviewId } = await open();
    fx.store.addComment(reviewId, { time: 1, text: "First" });
    fx.store.submit(reviewId);
    await mcp.call("wait_for_feedback", { reviewId, timeoutSeconds: 1 });
    expect(fx.store.reopen(reviewId).wasDelivered).toBe(true);
    fx.store.addComment(reviewId, { time: 2, text: "Second" });
    fx.store.submit(reviewId);
    const payload = parse(await mcp.call("wait_for_feedback", { reviewId, timeoutSeconds: 1 }));
    expect(payload.revised).toBe(true);
    expect(payload.message).toMatch(/replaces the earlier one/);
    expect(payload.comments).toHaveLength(2);
    expect(() => fx.store.reopen(reviewId) && fx.store.reopen(reviewId)).toThrow(/nothing to reopen/);
  });

  it("moves unsent comments forward when the agent ships a version first", async () => {
    const { reviewId } = await open();
    fx.store.addComment(reviewId, { time: 1, text: "Not sent yet" });
    await mcp.call("add_version", { reviewId, videoPath: fx.video });
    const review = fx.store.getReview(reviewId);
    expect(review.comments[0].version).toBe(2);
  });
});

describe("get_feedback", () => {
  it("delivers the sent round, and sends unsent comments when the user never pressed Send", async () => {
    const { reviewId } = await open();
    fx.store.addComment(reviewId, { time: 1, text: "Sent note" });
    fx.store.submit(reviewId);
    const sent = parse(await mcp.call("get_feedback", { reviewId }));
    expect(sent.status).toBe("feedback");
    expect(sent.comments.map((c: { text: string }) => c.text)).toEqual(["Sent note"]);
    // Pulling feedback consumes pending batches so wait_for_feedback doesn't replay them.
    expect(fx.store.undeliveredBatches(reviewId)).toHaveLength(0);
    const again = parse(await mcp.call("get_feedback", { reviewId }));
    expect(again.status).toBe("already_delivered");

    await mcp.call("add_version", { reviewId, videoPath: fx.video });
    fx.store.addComment(reviewId, { time: 2, text: "Typed but not sent" });
    const auto = parse(await mcp.call("get_feedback", {}));
    expect(auto.reviewId).toBe(reviewId);
    expect(auto.comments.map((c: { text: string }) => c.text)).toEqual(["Typed but not sent"]);
    expect(fx.store.getReview(reviewId).versions[1].sentAt).toBeDefined();

    const all = parse(await mcp.call("get_feedback", { reviewId, include: "all" }));
    expect(all.comments).toHaveLength(2);
  });

  it("without a reviewId, picks the review whose feedback hasn't been delivered", async () => {
    const a = await open();
    const b = parse(await mcp.call("open_review", { title: "Other", videoPath: fx.video }));
    fx.store.addComment(a.reviewId, { time: 1, text: "For A" });
    fx.store.submit(a.reviewId);
    expect(b.reviewId).not.toBe(a.reviewId);
    const res = parse(await mcp.call("get_feedback", {}));
    expect(res.reviewId).toBe(a.reviewId);
  });
});

describe("list_reviews", () => {
  it("lists reviews with where each round stands", async () => {
    const { reviewId } = await open();
    const empty = parse(await mcp.call("list_reviews"));
    expect(empty.reviews[0]).toMatchObject({
      reviewId,
      latestVersion: 1,
      state: "awaiting_user",
      videoPath: fx.video,
    });
    fx.store.addComment(reviewId, { time: 1, text: "x" });
    fx.store.submit(reviewId);
    const sent = parse(await mcp.call("list_reviews"));
    expect(sent.reviews[0].state).toBe("sent_not_delivered");
  });
});

describe("resolve_comments and add_version", () => {
  it("resolves by id or 'all', recording the version and note", async () => {
    const { reviewId } = await open();
    const a = fx.store.addComment(reviewId, { time: 1, text: "One" });
    fx.store.addComment(reviewId, { time: 2, text: "Two" });
    fx.store.submit(reviewId);

    const v2 = parse(await mcp.call("add_version", { reviewId, videoPath: fx.video, note: "Fixes" }));
    expect(v2.version).toBe(2);
    const noRender = await mcp.call("add_version", { reviewId, note: "Forgot the render" });
    expect(noRender.isError).toBe(true);

    const r1 = parse(await mcp.call("resolve_comments", { reviewId, ids: [a.id, "c_missing"], note: "Bigger logo" }));
    expect(r1.resolved).toEqual([a.id]);
    expect(r1.missing).toEqual(["c_missing"]);
    expect(r1.stillOpen).toBe(1);
    const resolved = fx.store.getReview(reviewId).comments.find((c) => c.id === a.id)!;
    expect(resolved.resolution).toEqual({ version: 2, note: "Bigger logo" });

    const r2 = parse(await mcp.call("resolve_comments", { reviewId, ids: ["all"] }));
    expect(r2.resolved).toHaveLength(1);
    expect(r2.stillOpen).toBe(0);
  });

  it("keeps earlier renders watchable after the file is overwritten", async () => {
    const { reviewId } = await open();
    fx.store.addComment(reviewId, { time: 1, text: "x" });
    fx.store.submit(reviewId);
    fs.writeFileSync(fx.video, "overwritten");
    await mcp.call("add_version", { reviewId, videoPath: fx.video });
    const review = fx.store.getReview(reviewId);
    const v1 = fx.store.videoFileFor(reviewId, review.versions[0])!;
    expect(fs.statSync(v1).size).toBeGreaterThan(1000);
    expect(fs.readFileSync(fx.store.videoFileFor(reviewId, review.versions[1])!, "utf8")).toBe("overwritten");
  });
});

describe("storyboards", () => {
  /** A folder of panel images; the bytes don't matter, only the files. */
  const makeBoard = (names: string[]) => {
    const dir = path.join(fx.project, "storyboard");
    fs.mkdirSync(dir, { recursive: true });
    for (const n of names) fs.writeFileSync(path.join(dir, n), `img:${n}`);
    return dir;
  };

  it("opens a storyboard from a folder, sorted by file name", async () => {
    const dir = makeBoard(["10.png", "2.png", "1.png", "notes.txt"]);
    const res = parse(await mcp.call("open_review", { title: "Launch board", panelsDir: dir }));
    const v1 = fx.store.getReview(res.reviewId).versions[0];
    expect(v1.panels!.map((p) => path.basename(p.sourcePath))).toEqual(["1.png", "2.png", "10.png"]);
    expect(v1.panels![0].image).toBe("v1-panels/01.png");
    expect(fx.store.panelFileFor(res.reviewId, v1, 3)).toContain(path.join("versions", "v1-panels", "03.png"));
  });

  it("returns comments by panel, with captions, and keeps old panels when files are overwritten", async () => {
    const dir = makeBoard(["a.png", "b.png"]);
    const { reviewId } = parse(
      await mcp.call("open_review", {
        title: "Board",
        panelsDir: dir,
        panels: [{ path: "a.png", title: "Cold open", caption: "Slow push in on the laptop" }, "b.png"],
      }),
    );
    fx.store.addComment(reviewId, { time: 0, panel: 1, x: 0.2, y: 0.8, text: "Make the laptop bigger" });
    fx.store.addComment(reviewId, { time: 0, panel: 2, text: "Swap this shot for a close-up" });
    fx.store.addComment(reviewId, { time: 0, wholeVideo: true, text: "Warmer colours overall" });
    expect(() => fx.store.addComment(reviewId, { time: 0, panel: 3, text: "nope" })).toThrow(/between 1 and 2/);
    fx.store.submit(reviewId);

    const result = await mcp.call("wait_for_feedback", { reviewId });
    const res = parse(result);
    expect(res.panels).toHaveLength(2);
    const byText = Object.fromEntries(res.comments.map((c: { text: string }) => [c.text, c]));
    expect(byText["Make the laptop bigger"].at).toBe("panel 1 (Cold open)");
    expect(byText["Make the laptop bigger"].kind).toBe("pin");
    expect(byText["Make the laptop bigger"].panel.caption).toBe("Slow push in on the laptop");
    expect(byText["Make the laptop bigger"].position.description).toMatch(/bottom left of panel/);
    expect(byText["Swap this shot for a close-up"].kind).toBe("panel");
    expect(byText["Warmer colours overall"].at).toBe("whole storyboard");
    const prompt = result.content[1].text!;
    expect(prompt).toContain("# Storyboard feedback");
    expect(prompt).toContain("update the panel images");

    fs.writeFileSync(path.join(dir, "a.png"), "img:new");
    const v2 = parse(await mcp.call("add_version", { reviewId, note: "Bigger laptop" }));
    expect(v2.version).toBe(2);
    const review = fx.store.getReview(reviewId);
    expect(review.versions[1].panels![0].title).toBe("Cold open");
    expect(fs.readFileSync(fx.store.panelFileFor(reviewId, review.versions[0], 1)!, "utf8")).toBe("img:a.png");
    expect(fs.readFileSync(fx.store.panelFileFor(reviewId, review.versions[1], 1)!, "utf8")).toBe("img:new");
  });

  it("rejects mixing panels with a video", async () => {
    const dir = makeBoard(["1.png"]);
    const res = await mcp.call("open_review", { panelsDir: dir, videoPath: fx.video });
    expect(res.isError).toBe(true);
  });
});

describe("presets", () => {
  it("lists and filters the seeded presets", async () => {
    const all = parse(await mcp.call("list_presets"));
    const seeded = fs.readdirSync(builtinPresetsDir).filter((d) => fs.existsSync(path.join(builtinPresetsDir, d, "style.json")));
    expect(seeded.length).toBeGreaterThanOrEqual(6);
    expect(all.count).toBe(seeded.length);
    const square = parse(await mcp.call("list_presets", { format: "1:1" }));
    expect(square.presets.map((p: { id: string }) => p.id)).toContain("bauhaus-grid");
    expect(square.presets.every((p: { format: string }) => p.format === "1:1")).toBe(true);
    const slow = parse(await mcp.call("list_presets", { pacing: "slow" }));
    expect(slow.presets.every((p: { pacing: string }) => p.pacing === "slow")).toBe(true);
    const q = parse(await mcp.call("list_presets", { query: "terminal" }));
    expect(q.presets[0].id).toBe("neon-terminal");
  });

  it("returns the look and lists the example files without pasting them", async () => {
    const res = parse(await mcp.call("get_preset", { id: "noir-quote" }));
    expect(res.style.palette.text).toMatch(/^#/);
    expect(res.style.fonts.display.family).toBe("Playfair Display");
    expect(res.guide.length).toBeGreaterThan(100);
    expect(res.howToUse).toMatch(/look, not a starting video/);
    expect(res.templateFiles).toContain("index.html");
    expect(res.templateSource).toBeUndefined();
    expect(fs.existsSync(res.previewVideo)).toBe(true);
    const missing = await mcp.call("get_preset", { id: "nope" });
    expect(missing.isError).toBe(true);
  });

  it("returns the example's source only when asked", async () => {
    const res = parse(await mcp.call("get_preset", { id: "noir-quote", includeTemplate: true }));
    const index = res.templateSource.find((f: { path: string }) => f.path === "index.html");
    expect(index.content).toContain('window.__timelines["noir-quote"]');
  });

  it("every seeded preset has a valid style.json and a Hyperframes composition", async () => {
    const all = parse(await mcp.call("list_presets"));
    for (const { id } of all.presets) {
      const p = parse(await mcp.call("get_preset", { id, includeTemplate: true }));
      for (const key of ["name", "tagline", "description", "palette", "fonts", "easing", "transitions", "textAnimations", "rhythm", "guide", "example"]) {
        expect(p.style[key], `${id}.${key}`).toBeTruthy();
      }
      expect(p.style.guide, id).toMatch(/^- Look only:/);
      const html = p.templateSource.find((f: { path: string }) => f.path === "index.html").content as string;
      expect(html, id).toContain(`data-composition-id="${id}"`);
      expect(html, id).toContain(`window.__timelines["${id}"]`);
      expect(html, id).toContain(`data-width="${p.style.width}"`);
    }
  });

  it("get_selected_preset points older skills to the picker", async () => {
    const res = parse(await mcp.call("get_selected_preset"));
    expect(res.selected).toBeNull();
    expect(res.next).toMatch(/open_picker/);
  });
});

describe("playbooks", () => {
  beforeEach(() => {
    writePlaybook(fx.store.userPlaybooksDir, samplePlaybook("test-cut", { name: "Test Cut", styles: "parts", stylesNote: "captions" }));
  });

  it("lists playbooks with their cost and project", async () => {
    const all = parse(await mcp.call("list_playbooks"));
    const mine = all.playbooks.find((p: { id: string }) => p.id === "test-cut");
    expect(mine).toMatchObject({ name: "Test Cut", cost: "Free to run", galleryUrl: "http://localhost:2400/playbooks/test-cut" });
    expect(parse(await mcp.call("list_playbooks", { query: "zzz-nothing" })).count).toBe(0);
  });

  it("returns the method, the folder and how the picked style combines", async () => {
    const res = parse(await mcp.call("get_playbook", { id: "test-cut", styleId: "bauhaus-grid" }));
    expect(res.skill).toContain("Do the thing.");
    expect(fs.existsSync(res.playbookDir)).toBe(true);
    expect(res.files).toContain(path.join("scripts", "run.sh"));
    expect(res.stylesSentence).toBe("Bauhaus Grid sets the captions.");
    expect(res.featuredStyles).toEqual([]);
    expect(res.styleForThisPlaybook).toBeUndefined();
    expect((await mcp.call("get_playbook", { id: "nope" })).isError).toBe(true);
  });

  it("hands over the settings of a style made for the playbook", async () => {
    writePlaybook(
      fx.store.userPlaybooksDir,
      samplePlaybook("styled-cut", {
        styles: "parts",
        stylesNote: "captions",
        featuredStyles: [
          { id: "bauhaus-grid", note: "Flat primaries.", settings: { theme: { accent: "#f2542d" } } },
          { id: "no-such-style" },
        ],
      }),
    );
    const plain = parse(await mcp.call("get_playbook", { id: "styled-cut" }));
    expect(plain.featuredStyles).toEqual([{ id: "bauhaus-grid", name: "Bauhaus Grid", note: "Flat primaries." }]);
    expect(plain.styleForThisPlaybook).toBeUndefined();
    const picked = parse(await mcp.call("get_playbook", { id: "styled-cut", styleId: "bauhaus-grid" }));
    expect(picked.styleForThisPlaybook).toMatchObject({ id: "bauhaus-grid", settings: { theme: { accent: "#f2542d" } } });
    const listed = parse(await mcp.call("list_playbooks", { query: "styled-cut" }));
    expect(listed.playbooks[0].featuredStyles).toEqual(["bauhaus-grid", "no-such-style"]);
  });

  it("lets the user pick a playbook and style while the agent waits", async () => {
    const opened = parse(await mcp.call("open_picker", { title: "Rocket launch" }));
    expect(opened.kinds).toEqual(["playbook", "style"]);
    expect(opened.url).toBe(`http://localhost:2400/pick/${opened.pickId}`);
    expect(parse(await mcp.call("wait_for_pick", { pickId: opened.pickId, timeoutSeconds: 1 })).status).toBe("pending");
    const waiting = mcp.call("wait_for_pick", { pickId: opened.pickId });
    setTimeout(() => fx.store.resolvePick(opened.pickId, { playbookId: "test-cut", styleId: "bauhaus-grid" }), 50);
    const res = parse(await waiting);
    expect(res).toMatchObject({ status: "picked", playbookId: "test-cut", styleId: "bauhaus-grid" });
    expect(res.playbook.stylesSentence).toBe("Bauhaus Grid sets the captions.");
    expect(res.style.style.name).toBe("Bauhaus Grid");
    expect(res.next).toMatch(/Test Cut playbook and the Bauhaus Grid style/);
  });

  it("allows picking nothing, and cancels an older pick when a new one starts", async () => {
    const first = parse(await mcp.call("open_picker", { kinds: ["style"] }));
    const second = parse(await mcp.call("open_picker", { kinds: ["style"] }));
    expect(parse(await mcp.call("wait_for_pick", { pickId: first.pickId })).status).toBe("cancelled");
    fx.store.resolvePick(second.pickId, { styleId: null });
    const res = parse(await mcp.call("wait_for_pick", { pickId: second.pickId }));
    expect(res).toMatchObject({ status: "picked", styleId: null, style: null, playbook: null });
  });

  it("tells the agent when the user closes the pick, and drops picks nobody is waiting on", async () => {
    const opened = parse(await mcp.call("open_picker", {}));
    expect(fx.store.activePick()?.id).toBe(opened.pickId);
    const waiting = mcp.call("wait_for_pick", { pickId: opened.pickId });
    setTimeout(() => fx.store.dismissPick(opened.pickId), 50);
    const res = parse(await waiting);
    expect(res.status).toBe("dismissed");
    expect(fx.store.activePick()).toBeNull();
    expect(() => fx.store.resolvePick(opened.pickId, {})).toThrow("This pick was closed");

    const idle = fx.store.createPick(["style"]);
    expect(fx.store.isListening(idle)).toBe(true);
    expect(fx.store.isListening({ ...idle, listenedAt: new Date(Date.now() - 60_000).toISOString() })).toBe(false);
    expect(fx.store.isListening(idle, 0)).toBe(false);
  });

  it("remembers the picks on the project", async () => {
    const opened = parse(await mcp.call("open_review", { title: "Rocket", videoPath: fx.video, playbookId: "test-cut", styleId: "bauhaus-grid" }));
    expect(fx.store.getReview(opened.reviewId)).toMatchObject({ playbookId: "test-cut", styleId: "bauhaus-grid" });
  });
});

describe("cloud projects", () => {
  it("returns the web app's address for a project that lives in the cloud", async () => {
    const cloudMcp = await connectClient({ ...fx.ctx, reviewUrl: (id: string) => (id.startsWith("rev_") ? `https://app.example.com/p/${id}` : undefined) });
    try {
      const res = parse(await cloudMcp.call("open_review", { title: "Cloud cut", videoPath: fx.video }));
      expect(res.url).toBe(`https://app.example.com/p/${res.reviewId}`);
      const added = parse(await cloudMcp.call("add_version", { reviewId: res.reviewId, videoPath: fx.video }));
      expect(added.url).toBe(`https://app.example.com/p/${res.reviewId}`);
      const listed = parse(await cloudMcp.call("list_reviews", {}));
      expect(listed.reviews[0].url).toBe(`https://app.example.com/p/${res.reviewId}`);
    } finally {
      await cloudMcp.close();
    }
  });
});
