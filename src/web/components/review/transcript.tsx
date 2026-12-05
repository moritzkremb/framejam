import { useEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode } from "react";
import type { ReviewComment, ReviewVersion, Transcript, TranscriptionStatus, TranscriptWord } from "@/lib/api";
import { diffWords } from "../../../core/transcript";
import type { ReviewDataSource } from "@/lib/data-source";
import { cn } from "@/lib/utils";

const cache = new Map<string, Transcript>();

/** The version's transcript, or null while loading and for versions without one. */
export function useTranscript(data: ReviewDataSource, reviewId: string, version: ReviewVersion | undefined) {
  const key = version?.transcript ? `${reviewId}:${version.number}:${version.transcript.file}:${version.transcript.words}` : null;
  const [loaded, setLoaded] = useState<{ key: string; transcript: Transcript } | null>(null);
  useEffect(() => {
    if (!key || !version || cache.has(key)) return;
    let cancelled = false;
    data
      .transcript(reviewId, version.number)
      .then((transcript) => {
        cache.set(key, transcript);
        if (!cancelled) setLoaded({ key, transcript });
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [data, reviewId, version, key]);
  if (!key) return null;
  return cache.get(key) ?? (loaded?.key === key ? loaded.transcript : null);
}

/** Index of the word being spoken at `t` (the last one that started), or -1 before the first. */
export function wordIndexAt(words: TranscriptWord[], t: number) {
  let lo = 0;
  let hi = words.length - 1;
  let found = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (words[mid].start <= t) {
      found = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  return found;
}

const FILLER = /^(u+m+|u+h+|e+r+m+|h+m+|m+h*m+|a+h+)[,.!?…]*$/i;

/** After the user scrolls the transcript, it stops following playback for this long. */
const HOLD_SCROLL_MS = 4000;

const VIEW_KEY = "framejam.transcript.view";

/** A wording change placed on the transcript: the words it covers, by index. */
export interface PlacedEdit {
  id: string;
  from: number;
  to: number;
  original: string;
  replacement: string;
  /** Still a draft on the open version, so it can be changed or undone. */
  editable: boolean;
}

/** Where each wording change sits in the words, by its time range. Overlapping ones after the first are left out. */
export function placeEdits(words: TranscriptWord[], comments: ReviewComment[], canEdit: boolean): PlacedEdit[] {
  const placed: PlacedEdit[] = [];
  for (const c of comments) {
    if (!c.wordEdit || c.endTime === undefined) continue;
    const from = words.findIndex((w) => w.start >= c.time - 0.02);
    if (from < 0) continue;
    let to = from;
    while (to + 1 < words.length && words[to + 1]!.start < c.endTime - 0.01) to++;
    placed.push({ id: c.id, from, to, original: c.wordEdit.original, replacement: c.wordEdit.replacement, editable: canEdit && c.status === "draft" });
  }
  placed.sort((a, b) => a.from - b.from);
  return placed.filter((e, i) => i === 0 || e.from > placed[i - 1]!.to);
}

export interface WordEditChange {
  start: number;
  end: number;
  original: string;
  /** Same as `original` when the change only undoes earlier ones. */
  replacement: string;
  /** Earlier wording changes inside the range, replaced by this one. */
  replaces: string[];
}

interface PanelProps {
  transcript: Transcript;
  time: number;
  playing: boolean;
  /** Selecting words comments on that range (only while the version is open). */
  canComment: boolean;
  range: { start: number; end: number } | null;
  onSeek(t: number): void;
  onRange(start: number, end: number): void;
  /** The version's comments; wording changes among them show in the text. */
  comments?: ReviewComment[];
  /** Typing over selected words saves a wording change. Without it, selecting only comments on the range. */
  onWordEdit?(change: WordEditChange): Promise<boolean>;
  /** Leave the selected words as a range and write an ordinary comment instead. */
  onCommentInstead?(): void;
}

interface Editing {
  from: number;
  to: number;
  /** The words as spoken. */
  original: string;
  /** The words as they read now, with earlier changes applied; what the box starts with. */
  current: string;
  replaces: string[];
}

/**
 * The transcript as paragraphs, with the user's wording changes shown in place as tracked changes (or as clean new
 * text). Click a word to jump there; select words and type over them to change them, or comment on them.
 */
export function TranscriptPanel({ transcript, time, playing, canComment, range, onSeek, onRange, comments = [], onWordEdit, onCommentInstead }: PanelProps) {
  const { words, paragraphs } = transcript;
  const rootRef = useRef<HTMLDivElement>(null);
  const userScrolled = useRef(0);
  const current = wordIndexAt(words, time);
  const speaking = current >= 0 && time < words[current].end + 0.3 ? current : -1;
  const canEdit = Boolean(onWordEdit) && canComment;
  const [editing, setEditing] = useState<Editing | null>(null);
  const [saving, setSaving] = useState(false);
  const [view, setView] = useState<"changes" | "clean">(() => {
    try {
      return localStorage.getItem(VIEW_KEY) === "clean" ? "clean" : "changes";
    } catch {
      return "changes";
    }
  });
  const chooseView = (v: "changes" | "clean") => {
    setView(v);
    try {
      localStorage.setItem(VIEW_KEY, v);
    } catch {
      /* private window */
    }
  };

  const edits = useMemo(() => placeEdits(words, comments, canEdit), [words, comments, canEdit]);
  const editAt = useMemo(() => new Map(edits.map((e) => [e.from, e])), [edits]);

  const blocks = useMemo(() => {
    const starts = paragraphs.length ? paragraphs : [0];
    return starts.map((s, i) => ({ from: s, to: starts[i + 1] ?? words.length }));
  }, [paragraphs, words.length]);

  // Thousands of words: they render once, and the spoken one is marked directly instead of re-rendering every frame.
  const rangeStart = range?.start;
  const rangeEnd = range?.end;
  const body = useMemo(() => {
    const out: ReactNode[] = [];
    let skipTo = -1;
    for (const b of blocks) {
      const parts: ReactNode[] = [];
      for (let i = b.from; i < b.to; i++) {
        if (i <= skipTo) continue;
        if (editing && i === editing.from) {
          parts.push(
            <InlineEditor
              key={`edit-${i}`}
              initial={editing.current}
              onCommit={(text) => void commitRef.current(text)}
              onCancel={() => setEditing(null)}
            />,
            " ",
          );
          skipTo = editing.to;
          continue;
        }
        const e = editAt.get(i);
        if (e) {
          parts.push(<EditMark key={`e-${e.id}`} edit={e} clean={view === "clean"} />, " ");
          skipTo = e.to;
          continue;
        }
        const w = words[i]!;
        parts.push(
          <span
            key={i}
            data-i={i}
            className={cn(FILLER.test(w.text) && "filler", rangeStart !== undefined && rangeEnd !== undefined && w.end > rangeStart && w.start < rangeEnd && "sel")}
          >
            {w.text}{" "}
          </span>,
        );
      }
      if (parts.length) out.push(<p key={b.from}>{parts}</p>);
    }
    return out;
  }, [blocks, words, rangeStart, rangeEnd, editAt, view, editing]);

  useEffect(() => {
    const el = speaking >= 0 ? rootRef.current?.querySelector(`[data-i="${speaking}"]`) : null;
    el?.classList.add("on");
    return () => el?.classList.remove("on");
  }, [speaking, body]);

  useEffect(() => {
    if (!playing || editing || current < 0 || Date.now() - userScrolled.current < HOLD_SCROLL_MS) return;
    rootRef.current?.querySelector(`[data-i="${current}"]`)?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [current, playing, editing]);

  /** The words from..to as they read now, with any wording changes inside applied. */
  const textNow = (from: number, to: number) => {
    const out: string[] = [];
    for (let i = from; i <= to; i++) {
      const e = editAt.get(i);
      if (e) {
        if (e.replacement) out.push(e.replacement);
        i = e.to;
      } else out.push(words[i]!.text);
    }
    return out.join(" ");
  };

  /** Opens the box on words from..to, widened to whole wording changes it touches. */
  const startEditing = (from: number, to: number) => {
    let a = from;
    let b = to;
    for (const e of edits) {
      if (e.to >= a && e.from <= b) {
        a = Math.min(a, e.from);
        b = Math.max(b, e.to);
      }
    }
    const touched = edits.filter((e) => e.to >= a && e.from <= b);
    if (touched.some((e) => !e.editable)) return false;
    setEditing({
      from: a,
      to: b,
      original: words
        .slice(a, b + 1)
        .map((w) => w.text)
        .join(" "),
      current: textNow(a, b),
      replaces: touched.map((e) => e.id),
    });
    return true;
  };

  const commit = async (text: string) => {
    if (!editing || !onWordEdit || saving) return;
    const replacement = text.replace(/\s+/g, " ").trim();
    if (replacement === editing.current.trim()) {
      setEditing(null);
      return;
    }
    setSaving(true);
    try {
      const start = words[editing.from]!.start;
      const ok = await onWordEdit({
        start,
        end: Math.max(words[editing.to]!.end, start + 0.1),
        original: editing.original,
        replacement,
        replaces: editing.replaces,
      });
      if (ok) setEditing(null);
    } finally {
      setSaving(false);
    }
  };
  const commitRef = useRef(commit);
  useEffect(() => {
    commitRef.current = commit;
  });

  /** A word index, or the first/last word of a wording change, for a node inside the text. */
  const indexOf = (node: Node | null, end: boolean) => {
    const el = node instanceof Element ? node : node?.parentElement;
    const hit = el?.closest<HTMLElement>("[data-i], [data-from]");
    if (!hit) return undefined;
    if (hit.dataset.i !== undefined) return Number(hit.dataset.i);
    return Number(end ? hit.dataset.to : hit.dataset.from);
  };

  const onMouseUp = (e: MouseEvent) => {
    if ((e.target as Element).closest?.(".fc-tc-input, .fc-tc-bar")) return;
    const sel = window.getSelection();
    const a = sel && !sel.isCollapsed ? indexOf(sel.anchorNode, false) : undefined;
    const b = sel && !sel.isCollapsed ? indexOf(sel.focusNode, false) : undefined;
    if (a !== undefined && b !== undefined && canComment) {
      const from = Math.min(a, b);
      const to = Math.max(indexOf(sel!.anchorNode, true)!, indexOf(sel!.focusNode, true)!);
      sel!.removeAllRanges();
      onRange(words[from]!.start, Math.max(words[to]!.end, words[from]!.start + 0.1));
      if (canEdit) startEditing(from, to);
      return;
    }
    const mark = (e.target as Element).closest?.<HTMLElement>("[data-from]");
    if (mark && (!sel || sel.isCollapsed)) {
      const from = Number(mark.dataset.from);
      onSeek(words[from]!.start);
      if (canEdit && mark.dataset.editable) startEditing(from, Number(mark.dataset.to));
      return;
    }
    const clicked = indexOf(e.target as Node, false);
    if (clicked !== undefined && (!sel || sel.isCollapsed)) onSeek(words[clicked]!.start);
  };

  const hold = () => {
    userScrolled.current = Date.now();
  };

  if (!words.length) {
    return (
      <div className="fc-transcript">
        <p className="fc-caption hint">No speech in this version.</p>
      </div>
    );
  }

  const hint = editing
    ? "Type the new words. Enter saves, Esc cancels. Put the words back as they were to undo the change."
    : canComment
      ? canEdit
        ? "Click a word to jump there. Select words and type over them to change them."
        : "Click a word to jump there. Select words to comment on them."
      : "Click a word to jump there.";

  return (
    <div ref={rootRef} className="fc-transcript" onMouseUp={onMouseUp} onWheel={hold} onTouchMove={hold}>
      <div className="fc-tc-bar">
        <p className="fc-caption hint">{hint}</p>
        {editing && onCommentInstead && (
          <button
            type="button"
            className="fc-btn ghost sm"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              setEditing(null);
              onCommentInstead();
            }}
          >
            Comment instead
          </button>
        )}
        {edits.length > 0 && !editing && (
          <div className="fc-seg" role="group" aria-label="Show the script">
            <button type="button" aria-pressed={view === "changes"} onClick={() => chooseView("changes")}>
              Changes ({edits.length})
            </button>
            <button type="button" aria-pressed={view === "clean"} onClick={() => chooseView("clean")}>
              Clean
            </button>
          </div>
        )}
      </div>
      {body}
    </div>
  );
}

/** One wording change in the text: struck-out and new words, or just the new words in the clean view. */
function EditMark({ edit, clean }: { edit: PlacedEdit; clean: boolean }) {
  const title = edit.editable ? `Was: “${edit.original}”. Click to change it again.` : `Was: “${edit.original}”`;
  return (
    <span
      className={cn("fc-tc", clean && "clean", edit.editable && "editable")}
      data-from={edit.from}
      data-to={edit.to}
      data-editable={edit.editable ? "1" : undefined}
      data-testid="tracked-change"
      title={title}
    >
      {clean
        ? edit.replacement || ""
        : diffWords(edit.original, edit.replacement).map((part, i) => {
            if (part.op === "del") return <del key={i}>{part.text}</del>;
            if (part.op === "ins") return <ins key={i}>{part.text}</ins>;
            return <span key={i}>{part.text}</span>;
          }).flatMap((node, i) => (i ? [" ", node] : [node]))}
    </span>
  );
}

/** The selected words, typed over in place. Starts with them all selected, so typing replaces them. */
function InlineEditor({ initial, onCommit, onCancel }: { initial: string; onCommit(text: string): void; onCancel(): void }) {
  const ref = useRef<HTMLSpanElement>(null);
  const done = useRef(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.textContent = initial;
    el.focus();
    const r = document.createRange();
    r.selectNodeContents(el);
    const s = window.getSelection();
    s?.removeAllRanges();
    s?.addRange(r);
  }, [initial]);
  const finish = (save: boolean) => {
    if (done.current) return;
    done.current = true;
    if (save) onCommit(ref.current?.textContent ?? "");
    else onCancel();
  };
  return (
    <span
      ref={ref}
      className="fc-tc-input"
      contentEditable
      suppressContentEditableWarning
      role="textbox"
      aria-label="New words"
      data-testid="word-edit"
      spellCheck
      onKeyDown={(e) => {
        if (e.key === "Enter" && !e.shiftKey) {
          e.preventDefault();
          finish(true);
        } else if (e.key === "Escape") {
          e.preventDefault();
          e.stopPropagation();
          finish(false);
        }
      }}
      onBlur={() => finish(true)}
    />
  );
}

const started = new Set<string>();

/**
 * Local transcription for a video version without a transcript: starts on its own when whisper.cpp and a model are
 * installed, and reports progress. Null when the version has a transcript, is a storyboard, or the source can't.
 */
export function useTranscription(data: ReviewDataSource, reviewId: string, version: ReviewVersion | undefined) {
  const n = version && !version.transcript && !version.panels?.length && data.transcription ? version.number : undefined;
  const key = n === undefined ? null : `${reviewId}:${n}`;
  const [status, setStatus] = useState<{ key: string; status: TranscriptionStatus } | null>(null);
  // Bumped by the buttons: `start` asks the server to transcribe, otherwise it just looks again.
  const [request, setRequest] = useState({ seq: 0, start: false });

  useEffect(() => {
    if (!key || n === undefined) return;
    let cancelled = false;
    let timer: number | undefined;
    const poll = async (start: boolean) => {
      try {
        let s = start ? await data.transcribe!(reviewId, n) : await data.transcription!(reviewId, n);
        // Transcribing is free and stays on this computer, so it starts by itself when everything is installed.
        if (s.state === "ready" && !started.has(key)) {
          started.add(key);
          s = await data.transcribe!(reviewId, n);
        }
        if (cancelled) return;
        setStatus({ key, status: s });
        if (s.state === "queued" || s.state === "running") timer = window.setTimeout(() => void poll(false), 1000);
      } catch {
        /* the server went away; the review page shows that */
      }
    };
    void poll(request.start);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [data, reviewId, n, key, request]);

  if (!key) return null;
  return {
    status: status?.key === key ? status.status : null,
    /** Starts transcribing (downloading the model first if needed), or retries after a failure. */
    start: () => setRequest((r) => ({ seq: r.seq + 1, start: true })),
    /** Looks again, e.g. after installing whisper.cpp. */
    recheck: () => setRequest((r) => ({ seq: r.seq + 1, start: false })),
  };
}

const pct = (p: number | undefined) => (p === undefined ? "" : ` ${Math.round(p * 100)}%`);

/** What the Transcript tab shows while there's no transcript yet. */
export function TranscriptionState({ transcription }: { transcription: NonNullable<ReturnType<typeof useTranscription>> }) {
  const { status, start, recheck } = transcription;
  if (!status) return <div className="fc-transcript" />;
  const mac = /Mac/.test(navigator.platform);
  let body: ReactNode;
  switch (status.state) {
    case "ready":
    case "queued":
    case "running": {
      const downloading = status.state !== "ready" && status.downloading !== undefined;
      const progress = status.state === "ready" ? undefined : downloading ? status.downloading : status.progress;
      body = (
        <>
          <p>{downloading ? `Downloading the speech model…${pct(progress)}` : `Transcribing on this computer…${pct(progress)}`}</p>
          <div className="fc-progress">
            <span style={{ width: `${(progress ?? 0) * 100}%` }} />
          </div>
        </>
      );
      break;
    }
    case "no-model":
      body = (
        <>
          <p>Transcribe this video to see what's said and comment on words.</p>
          <p className="hint">
            The first time, FrameJam downloads a speech model ({status.modelSize}) from Hugging Face. Your video stays on this computer.
          </p>
          <button type="button" className="fc-btn sm" onClick={start}>
            Transcribe
          </button>
        </>
      );
      break;
    case "no-tool":
      body = (
        <>
          <p>To see what's said, install {status.ffmpeg ? "whisper.cpp" : "ffmpeg and whisper.cpp"}. FrameJam then transcribes each version on this computer.</p>
          {mac ? (
            <code>brew install {status.ffmpeg ? "" : "ffmpeg "}whisper-cpp</code>
          ) : (
            <a href="https://github.com/ggml-org/whisper.cpp#quick-start" target="_blank" rel="noreferrer">
              How to install whisper.cpp
            </a>
          )}
          <p className="hint">Or ask your agent to attach a transcript.</p>
          <button type="button" className="fc-btn ghost sm" onClick={recheck}>
            Check again
          </button>
        </>
      );
      break;
    case "failed":
      body = (
        <>
          <p>Couldn't transcribe this version{status.error ? `: ${status.error}` : "."}</p>
          <button type="button" className="fc-btn sm" onClick={start}>
            Try again
          </button>
        </>
      );
      break;
    default:
      body = null;
  }
  return <div className="fc-transcript fc-transcribe">{body}</div>;
}
