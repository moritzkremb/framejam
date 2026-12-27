import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { JsonStore } from "../src/server/json-store.ts";
import { createTranscriber, findModel, findVadModel } from "../src/server/transcribe.ts";

const hasFfmpeg = spawnSync("ffmpeg", ["-version"], { stdio: "ignore" }).status === 0;

/** Stands in for whisper-cli: writes whisper.cpp's JSON for two words next to `-of`, and its arguments to `args`. */
const FAKE_WHISPER = `#!/bin/sh
echo "$@" >> "$(dirname "$0")/args"
while [ $# -gt 0 ]; do [ "$1" = "-of" ] && out="$2"; shift; done
echo "progress = 50%" >&2
cat > "$out.json" <<'JSON'
{"transcription":[{"offsets":{"from":0,"to":400},"text":" Hello"},{"offsets":{"from":400,"to":900},"text":" there."}]}
JSON
`;

let root: string;
let saved: NodeJS.ProcessEnv;

beforeEach(() => {
  saved = { ...process.env };
  root = fs.mkdtempSync(path.join(os.tmpdir(), "framejam-transcribe-"));
  // No real models or tools from this computer.
  process.env.HOME = path.join(root, "home");
  process.env.FRAMEJAM_HOME = path.join(root, "data");
  delete process.env.FRAMEJAM_WHISPER_MODEL;
  delete process.env.FRAMEJAM_WHISPER_VAD_MODEL;
  fs.mkdirSync(process.env.HOME, { recursive: true });
});

afterEach(() => {
  process.env = saved;
  fs.rmSync(root, { recursive: true, force: true });
});

function fixture() {
  const store = new JsonStore(process.env.FRAMEJAM_HOME!);
  const video = path.join(root, "v1.mp4");
  spawnSync("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", "sine=duration=1", "-f", "lavfi", "-i", "color=size=64x64:duration=1", "-shortest", video]);
  const { review } = store.openReview({ title: "Talk", videoPath: video });
  return { store, id: review.id };
}

const fakeWhisper = (script = FAKE_WHISPER) => {
  const file = path.join(root, "whisper-cli");
  fs.writeFileSync(file, script, { mode: 0o755 });
  return file;
};

/** Points FrameJam at empty speech and voice detection models. */
const fakeModels = (vad = true) => {
  process.env.FRAMEJAM_WHISPER_MODEL = path.join(root, "ggml-small.bin");
  fs.writeFileSync(process.env.FRAMEJAM_WHISPER_MODEL, "");
  if (!vad) return;
  process.env.FRAMEJAM_WHISPER_VAD_MODEL = path.join(root, "ggml-silero-v5.1.2.bin");
  fs.writeFileSync(process.env.FRAMEJAM_WHISPER_VAD_MODEL, "");
};

const whisperArgs = () => fs.readFileSync(path.join(root, "args"), "utf8").trim().split("\n");

const until = async (check: () => Promise<boolean>) => {
  for (let i = 0; i < 100 && !(await check()); i++) await new Promise((r) => setTimeout(r, 50));
};

describe("findModel", () => {
  it("prefers the most accurate model it finds", () => {
    const dir = path.join(process.env.HOME!, ".cache", "whisper.cpp");
    fs.mkdirSync(dir, { recursive: true });
    for (const f of ["ggml-base.en.bin", "ggml-large-v3-turbo.bin", "ggml-silero-v5.bin"]) fs.writeFileSync(path.join(dir, f), "");
    expect(path.basename(findModel()!)).toBe("ggml-large-v3-turbo.bin");
    expect(path.basename(findVadModel()!)).toBe("ggml-silero-v5.bin");
  });

  it("picks the newest voice detection model", () => {
    const dir = path.join(process.env.FRAMEJAM_HOME!, "models");
    fs.mkdirSync(dir, { recursive: true });
    for (const f of ["ggml-silero-v5.1.2.bin", "ggml-silero-v5.10.0.bin", "ggml-silero-v4.bin"]) fs.writeFileSync(path.join(dir, f), "");
    expect(path.basename(findVadModel()!)).toBe("ggml-silero-v5.10.0.bin");
  });
});

describe.skipIf(!hasFfmpeg)("local transcription", () => {
  it("asks for whisper.cpp when it isn't installed", async () => {
    process.env.FRAMEJAM_WHISPER = path.join(root, "missing-whisper");
    const { store, id } = fixture();
    expect(await createTranscriber(store).status(id, 1)).toEqual({ state: "no-tool", ffmpeg: true });
  });

  it("offers to download a model when there's none", async () => {
    process.env.FRAMEJAM_WHISPER = fakeWhisper();
    const { store, id } = fixture();
    expect((await createTranscriber(store).status(id, 1)).state).toBe("no-model");
  });

  it("asks before downloading the voice detection model when only that is missing", async () => {
    process.env.FRAMEJAM_WHISPER = fakeWhisper();
    fakeModels(false);
    const { store, id } = fixture();
    expect(await createTranscriber(store).status(id, 1)).toEqual({ state: "no-model", modelSize: "885 KB", voiceOnly: true });
  });

  it("transcribes the render and saves it as the version's transcript", async () => {
    process.env.FRAMEJAM_WHISPER = fakeWhisper();
    fakeModels();
    const { store, id } = fixture();
    const t = createTranscriber(store);
    expect((await t.status(id, 1)).state).toBe("ready");
    expect(["queued", "running"]).toContain((await t.start(id, 1)).state);
    await until(async () => (await t.status(id, 1)).state === "done");
    expect(await t.status(id, 1)).toEqual({ state: "done", local: true });
    const version = store.getReview(id).versions[0];
    expect(store.transcriptFor(id, version)?.words.map((w) => w.text)).toEqual(["Hello", "there."]);
    // Only the parts with speech, so music and silence don't become words.
    expect(whisperArgs()).toEqual([expect.stringContaining(`--vad -vm ${process.env.FRAMEJAM_WHISPER_VAD_MODEL}`)]);
  });

  it("still transcribes with a whisper.cpp too old for voice detection", async () => {
    const old = FAKE_WHISPER.replace('echo "$@"', 'case "$*" in *--vad*) echo "error: unknown argument: --vad" >&2; exit 0;; esac\necho "$@"');
    process.env.FRAMEJAM_WHISPER = fakeWhisper(old);
    fakeModels();
    const { store, id } = fixture();
    const t = createTranscriber(store);
    await t.start(id, 1);
    await until(async () => (await t.status(id, 1)).state === "done");
    expect(store.transcriptFor(id, store.getReview(id).versions[0])?.words.map((w) => w.text)).toEqual(["Hello", "there."]);
    expect(whisperArgs()[0]).not.toContain("--vad");
  });

  it("keeps a transcript the agent attached while it ran", async () => {
    process.env.FRAMEJAM_WHISPER = fakeWhisper();
    fakeModels();
    const { store, id } = fixture();
    store.setTranscript(id, 1, { words: [{ text: "Agent", start: 0, end: 1 }], paragraphs: [0] }, "/agent/words.json");
    const t = createTranscriber(store);
    expect(await t.start(id, 1)).toEqual({ state: "done", local: false });
    expect(store.transcriptFor(id, store.getReview(id).versions[0])?.words[0].text).toBe("Agent");
  });
});
