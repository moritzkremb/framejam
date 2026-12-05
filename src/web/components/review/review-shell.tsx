import { ChevronDown, ChevronLeft, ChevronRight, Clock, Columns2, Copy, Download, Keyboard, Loader2, MessageSquare, X } from "lucide-react";
import { Popover } from "radix-ui";
import { useEffect, useState, type CSSProperties, type PointerEvent as ReactPointerEvent, type ReactNode, type RefObject } from "react";
import { toast } from "sonner";
import { BackHeader } from "@/components/header";
import { UploadState } from "@/components/review/upload-state";
import { Menu, MenuItem, MenuLabel, MenuSeparator } from "@/components/menu";
import { CommentList, type CommentFooter } from "@/components/review/comment-list";
import { Handoff } from "@/components/review/dock";
import { Logo } from "@/components/review/logo";
import type { ReviewRole } from "@/components/review/numbering";
import { ShareStatus } from "@/components/review/share-status";
import type { ReviewState } from "@/components/review/use-review";
import { copyText, relativeTime, thumbUrl, type Review, type ReviewComment, type ReviewVersion } from "@/lib/api";
import type { ReviewDataSource } from "@/lib/data-source";
import { cn, MOD_KEY } from "@/lib/utils";

/** Below this width the comments sit under the video and the page scrolls; in full screen the sidebar slides over it. */
export const OVERLAY_BELOW = 720;

function readCollapsed() {
  try {
    return localStorage.getItem("framejam:sidebar") === "collapsed";
  } catch {
    return false;
  }
}

/**
 * Open/closed state of the comments sidebar: remembered as a column, transient as an overlay. On a narrow page the
 * comments are `stacked` under the video instead and always shown. In full screen the sidebar has its own open state:
 * it starts open and isn't saved.
 */
export function useSidebar(width: number, fullscreen = false) {
  const [collapsed, setCollapsed] = useState(readCollapsed);
  const [fullscreenOpen, setFullscreenOpen] = useState(true);
  const narrow = width > 0 && width < OVERLAY_BELOW;
  const stacked = narrow && !fullscreen;
  const overlay = narrow && fullscreen;
  const open = stacked || (fullscreen ? fullscreenOpen : !collapsed);
  const setOpen = (next: boolean) => {
    if (stacked) return;
    if (fullscreen) return setFullscreenOpen(next);
    setCollapsed(!next);
    try {
      localStorage.setItem("framejam:sidebar", next ? "open" : "collapsed");
    } catch {
      /* private mode */
    }
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== "b" || !(e.metaKey || e.ctrlKey) || e.shiftKey || e.altKey) return;
      e.preventDefault();
      setOpen(!open);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
  return { overlay, stacked, open, setOpen, openForFullscreen: () => setFullscreenOpen(true) };
}

const SIDE_W_KEY = "framejam:side-w";
const SIDE_MIN = 280;
/** The video keeps at least this much room when the sidebar is dragged wider. */
const STAGE_MIN = 420;

function readSideWidth(): number | null {
  try {
    const n = Number(localStorage.getItem(SIDE_W_KEY));
    return Number.isFinite(n) && n >= SIDE_MIN ? n : null;
  } catch {
    return null;
  }
}

/**
 * The sidebar's width when the user dragged the divider (remembered), or null for the default. `handle` is the
 * divider to put inside the review container; double-click it to go back to the default.
 */
export function useSideWidth(containerRef: RefObject<HTMLElement | null>, enabled: boolean) {
  const [width, setWidth] = useState<number | null>(readSideWidth);
  const save = (w: number | null) => {
    try {
      if (w === null) localStorage.removeItem(SIDE_W_KEY);
      else localStorage.setItem(SIDE_W_KEY, String(Math.round(w)));
    } catch {
      /* private mode */
    }
  };
  const clamp = (w: number) => {
    const total = containerRef.current?.getBoundingClientRect().width ?? 0;
    return Math.max(SIDE_MIN, Math.min(w, total - STAGE_MIN));
  };
  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    const box = containerRef.current?.getBoundingClientRect();
    if (!box) return;
    e.preventDefault();
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    let last = width;
    const move = (ev: PointerEvent) => {
      last = clamp(box.right - ev.clientX);
      setWidth(last);
    };
    const up = () => {
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
      save(last);
    };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
  };
  const handle = enabled ? (
    <div
      className="fc-side-resize"
      role="separator"
      aria-orientation="vertical"
      aria-label="Drag to resize the sidebar; double-click to reset"
      title="Drag to resize · double-click to reset"
      data-testid="side-resize"
      onPointerDown={onPointerDown}
      onDoubleClick={() => {
        setWidth(null);
        save(null);
      }}
    />
  ) : null;
  // The video keeps its minimum even when the window shrinks after a drag.
  const style = enabled && width !== null ? ({ "--side-w": `max(${SIDE_MIN}px, min(${width}px, calc(100% - ${STAGE_MIN}px)))` } as CSSProperties) : undefined;
  return { style, handle };
}

/** Whether the stage has the comments rail beside it instead of the sidebar. */
export const railed = (side: SidebarState) => !side.stacked && (!side.open || side.overlay);

/** Brings the comments into view: opens the sidebar, or scrolls down to them when they're under the video. */
export function showComments(side: SidebarState) {
  if (side.stacked) document.querySelector(".fc-side")?.scrollIntoView({ block: "start", behavior: "smooth" });
  else side.setOpen(true);
}

export type SidebarState = ReturnType<typeof useSidebar>;
export type SidebarTab = "comments" | "transcript" | "notes";

/** A label and the keys that trigger it, shown one key per chip. */
export type Shortcut = [label: string, keys: string[]];

/** Keyboard button that lists every shortcut; `?` opens it too. */
function ShortcutsButton({ shortcuts }: { shortcuts: Shortcut[] }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (e.key !== "?" || e.metaKey || e.ctrlKey || e.altKey || target?.closest?.("input, textarea, [contenteditable=true]")) return;
      e.preventDefault();
      setOpen((o) => !o);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger asChild>
        <button type="button" className="fc-btn ghost icon sm fc-shortcuts-btn" aria-label="Keyboard shortcuts" title="Keyboard shortcuts (?)">
          <Keyboard className="fc-i sm" />
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content className="fc-menu fc-shortcuts" align="end" sideOffset={6}>
          <div className="t">Keyboard shortcuts</div>
          <dl>
            {shortcuts.map(([label, keys]) => (
              <div key={label} className="row">
                <dt>{label}</dt>
                <dd>
                  {keys.map((k) => (
                    <kbd key={k} className="fc-kbd">
                      {k}
                    </kbd>
                  ))}
                </dd>
              </div>
            ))}
          </dl>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

type SaveFilePicker = (options: {
  suggestedName: string;
  types: { description: string; accept: Record<string, string[]> }[];
}) => Promise<FileSystemFileHandle>;

const PICKER_BLOCKED_KEY = "framejam:save-picker-blocked";

function pickerBlocked() {
  try {
    return localStorage.getItem(PICKER_BLOCKED_KEY) === "1";
  } catch {
    return false;
  }
}

function markPickerBlocked() {
  try {
    localStorage.setItem(PICKER_BLOCKED_KEY, "1");
  } catch {
    // Without storage the picker is simply tried again next time.
  }
}

/**
 * Saves a copy of a version's render where the user picks. Chromium browsers (Chrome, Edge, Cursor's built-in
 * browser) show their own save dialog; elsewhere the server opens the system's, or saves to Downloads without one.
 */
async function downloadVideo(data: ReviewDataSource, review: Review, version: ReviewVersion) {
  const ext = version.videoPath?.match(/\.\w+$/)?.[0] ?? ".mp4";
  const suggestedName = `${review.title} v${version.number}`.replace(/[\\/:*?"<>|]+/g, "-").trim() || "video";
  const picker = (window as { showSaveFilePicker?: SaveFilePicker }).showSaveFilePicker;
  try {
    if (picker && !pickerBlocked()) {
      let handle: FileSystemFileHandle | undefined;
      try {
        handle = await picker({ suggestedName: suggestedName + ext, types: [{ description: "Video", accept: { "video/mp4": [ext] } }] });
      } catch (e) {
        if ((e as Error).name === "AbortError") return;
        // The picker exists but isn't allowed here: let the server ask instead.
      }
      if (handle) {
        const res = await fetch(data.videoUrl(review.id, version.number));
        if (!res.ok || !res.body) throw new Error("Couldn't read the video");
        let writable: FileSystemWritableFileStream | undefined;
        try {
          writable = await handle.createWritable();
        } catch {
          // Some embedded browsers show the picker but refuse to write. Use the system dialog from now on.
          await res.body.cancel();
          await (handle as FileSystemFileHandle & { remove?: () => Promise<void> }).remove?.().catch(() => {});
          markPickerBlocked();
        }
        if (writable) {
          await res.body.pipeTo(writable);
          toast.success("Video saved", { description: handle.name });
          return;
        }
      }
    }
    const saved = await data.downloadVideo(review.id, version.number);
    if ("cancelled" in saved) return;
    toast.success(saved.chosen ? "Video saved" : "Saved to Downloads", { description: saved.path });
  } catch (e) {
    toast.error((e as Error).message);
  }
}

/** Icon button beside Finish review that saves a copy of the version's video. */
export function DownloadButton({ data, review, version }: { data: ReviewDataSource; review: Review; version: ReviewVersion }) {
  const [saving, setSaving] = useState(false);
  return (
    <button
      type="button"
      className="fc-btn outline icon"
      aria-label="Download video"
      title="Download this version's video"
      disabled={saving}
      onClick={async () => {
        setSaving(true);
        await downloadVideo(data, review, version);
        setSaving(false);
      }}
      data-testid="download-video"
    >
      {saving ? <Loader2 className="fc-i sm fc-spin" /> : <Download className="fc-i sm" />}
    </button>
  );
}

/**
 * The review header. The creator gets the back arrow, the share chip and the version menu with Compare, Copy and
 * Download; a guest gets the logo, the same version menu (versions only) and `actions` (Approve).
 */
export function ReviewHeader({
  r,
  role = "local",
  subline,
  shortcuts,
  onPickVersion,
  onCompare,
  actions,
}: {
  r: ReviewState;
  role?: ReviewRole;
  subline: string;
  shortcuts: Shortcut[];
  onPickVersion(n: number): void;
  onCompare?: () => void;
  actions?: ReactNode;
}) {
  const { review, version, latest } = r;
  if (!review || !version || !latest) return null;
  const guest = role === "guest";
  const versions = review.versions.map((v) => (
    <MenuItem key={v.number} checked={v.number === version.number} hint={v.number === latest.number ? "latest" : relativeTime(v.createdAt)} onSelect={() => onPickVersion(v.number)}>
      v{v.number}
      {v.note ? ` · ${v.note}` : ""}
    </MenuItem>
  ));
  const trigger = (
    <button type="button" className="fc-btn sm" aria-label={guest ? "Versions" : "Versions and more"} data-testid="version-menu">
      v{version.number} <ChevronDown className="fc-i xs" />
    </button>
  );
  if (guest) {
    return (
      <header className="fc-header fc-share-h">
        <Logo />
        <div className="titles">
          <span className="t" title={review.title}>
            {review.title}
          </span>
          <span className="s">{subline}</span>
        </div>
        {shortcuts.length > 0 && <ShortcutsButton shortcuts={shortcuts} />}
        {review.versions.length > 1 && (
          <Menu label="Versions" trigger={trigger}>
            <MenuLabel>Version</MenuLabel>
            {versions}
          </Menu>
        )}
        {actions}
      </header>
    );
  }
  return (
    <>
    <BackHeader to="/" title={review.title} sub={subline}>
      <ShareStatus data={r.data} reviewId={review.id} latestVersion={latest.number} />
      {shortcuts.length > 0 && <ShortcutsButton shortcuts={shortcuts} />}
      <Menu label="Versions and more" trigger={trigger}>
        <MenuLabel>Version</MenuLabel>
        {versions}
        <MenuSeparator />
        {onCompare && (
          <MenuItem icon={<Columns2 className="fc-i sm" />} onSelect={onCompare}>
            Compare versions
          </MenuItem>
        )}
        <MenuItem
          icon={<Copy className="fc-i sm" />}
          onSelect={async () => {
            try {
              await copyText(await r.data.prompt(review.id, version.number));
              toast.success("Comments copied as text", { description: "Paste them into any agent chat." });
            } catch (e) {
              toast.error((e as Error).message);
            }
          }}
        >
          Copy comments as text
        </MenuItem>
        {version.videoPath && (
          <MenuItem icon={<Download className="fc-i sm" />} onSelect={() => void downloadVideo(r.data, review, version)}>
            Download video
          </MenuItem>
        )}
      </Menu>
    </BackHeader>
    <UploadState version={version} />
    </>
  );
}

/** A cloud project's newest version while its video is still on the way up: header, upload progress and the poster. */
export function UploadWait({ r, poster, onCompare }: { r: ReviewState; poster?: string; onCompare?: () => void }) {
  const version = r.version!;
  return (
    <>
      <ReviewHeader
        r={r}
        subline={`Version ${version.number} · uploading`}
        shortcuts={[]}
        onPickVersion={(n) => r.setActiveVersion(n)}
        onCompare={onCompare}
      />
      <div className="fc-upload-wait" data-testid="upload-wait">
        {poster ? <img src={poster} alt="" /> : <div className="fc-skel" style={{ aspectRatio: "16 / 9", borderRadius: 14 }} />}
        <p>The video plays here as soon as it's uploaded. Comments open then.</p>
      </div>
    </>
  );
}

/** Under the stage: the comment box while the round is open, the handoff once finished, or a bar on old versions. */
export function ReviewBottom({ r, role = "local", comments, dock, onLatest }: { r: ReviewState; role?: ReviewRole; comments: ReviewComment[]; dock: ReactNode; onLatest(): void }) {
  const { review, version, isLatest, isOpen } = r;
  if (!review || !version) return null;
  if (!isLatest) {
    return (
      <div className="fc-oldbar">
        <Clock className="fc-i sm" />
        <span className="fc-grow">
          You're looking at <b>version {version.number}</b>.{" "}
          {role === "guest"
            ? "New comments go on the latest version."
            : version.sentAt
              ? `Its comments made version ${version.number + 1}.`
              : "Its review was never finished."}
        </span>
        <button type="button" className="fc-btn primary sm" onClick={onLatest}>
          Go to latest
        </button>
      </div>
    );
  }
  if (isOpen) return <>{dock}</>;
  const batch = version.batchId ? review.batches.find((b) => b.id === version.batchId) : undefined;
  return (
    <Handoff
      reviewId={review.id}
      delivered={Boolean(batch?.deliveredAt)}
      listening={Boolean(review.agentListening)}
      outdated={Boolean(review.agentOutdated)}
      autoCopied={r.autoCopied}
      count={comments.length}
      nextVersion={version.number + 1}
      onReopen={r.reopen}
    />
  );
}

/** How a guest's comments differ in the list: only their own drafts can change, and a failed voice upload says why. */
export interface CommentRules {
  editable(c: ReviewComment): boolean;
  onSave(c: ReviewComment, text: string): Promise<void>;
  onDelete(c: ReviewComment): Promise<void>;
  frameUrl(file: string): string;
  footer?: CommentFooter;
}

export function ReviewSidebar({
  r,
  side,
  comments,
  selectedId,
  emptyState,
  label,
  footer,
  transcript,
  notes,
  tab = "comments",
  onTab,
  onSelect,
  onPoint,
  rules,
  before,
}: {
  r: ReviewState;
  side: SidebarState;
  /** In the order they're numbered (`numberComments`). */
  comments: ReviewComment[];
  selectedId: string | null;
  emptyState: ReactNode;
  label?(c: ReviewComment): string;
  /** Pinned under the comment list (the comment box, in full screen). */
  footer?: ReactNode;
  /** Replaces the creator's rules (everything editable while the round is open). */
  rules?: CommentRules;
  /** Above the comments (who approved, on a shared link). */
  before?: ReactNode;
  /** With a transcript the sidebar has two tabs: comments and the transcript. */
  transcript?: ReactNode;
  /** The Notes tab: handoff notes and source files, for a version that has them. */
  notes?: ReactNode;
  tab?: SidebarTab;
  onTab?(tab: SidebarTab): void;
  onSelect(c: ReviewComment): void;
  /** A pointing phrase in a spoken comment was clicked. */
  onPoint?(c: ReviewComment, point: number): void;
}) {
  if (!side.open) return null;
  const count = comments.length > 0 && <span className={cn("fc-count", r.isOpen ? "draft" : "sent")}>{comments.length}</span>;
  const showTranscript = Boolean(transcript) && tab === "transcript";
  const showNotes = Boolean(notes) && tab === "notes";
  return (
    <aside className={cn("fc-side", side.overlay && "overlay", side.stacked && "stacked")} aria-label={showTranscript ? "Transcript" : showNotes ? "Notes" : "Comments"}>
      <div className="fc-side-h">
        {transcript || notes ? (
          <div className="fc-tabs" role="tablist">
            <button type="button" role="tab" aria-selected={!showTranscript && !showNotes} onClick={() => onTab?.("comments")}>
              Comments {count}
            </button>
            {transcript && (
              <button type="button" role="tab" aria-selected={showTranscript} onClick={() => onTab?.("transcript")}>
                Transcript
              </button>
            )}
            {notes && (
              <button type="button" role="tab" aria-selected={showNotes} onClick={() => onTab?.("notes")} data-testid="notes-tab">
                Notes
              </button>
            )}
          </div>
        ) : (
          <>
            <span className="fc-h3">Comments</span>
            {count}
          </>
        )}
        <span className="fc-grow" />
        {!side.stacked && (
          <button type="button" className="fc-btn ghost icon sm round" aria-label="Hide comments" title={`Hide comments (${MOD_KEY}B)`} onClick={() => side.setOpen(false)}>
            {side.overlay ? <X className="fc-i sm" /> : <ChevronRight className="fc-i sm" />}
          </button>
        )}
      </div>
      <div className="fc-side-body">
        {showTranscript ? (
          transcript
        ) : showNotes ? (
          notes
        ) : (
          <>
            {before}
            {comments.length ? (
              <CommentList
                comments={comments}
                editable={rules?.editable ?? r.isOpen}
                selectedId={selectedId}
                label={label}
                onSelect={onSelect}
                frameUrl={rules?.frameUrl ?? ((file) => thumbUrl(r.review?.id ?? "", file))}
                onPoint={onPoint}
                onSave={rules?.onSave ?? r.saveComment}
                onDelete={rules?.onDelete ?? r.deleteComment}
                footer={rules?.footer}
              />
            ) : r.isOpen ? (
              emptyState
            ) : (
              <p className="fc-caption" style={{ padding: "4px 2px" }}>
                No comments on this version.
              </p>
            )}
          </>
        )}
      </div>
      {footer && <div className="fc-side-foot">{footer}</div>}
    </aside>
  );
}

export function CommentsRail({ side, count, open }: { side: SidebarState; count: number; open: boolean }) {
  return (
    <div className="fc-rail">
      <button type="button" className="fc-railbtn" aria-label="Show comments" title={`Show comments (${MOD_KEY}B)`} onClick={() => side.setOpen(true)}>
        <ChevronLeft className="fc-i sm" />
      </button>
      <button type="button" className="fc-railbtn" aria-label={`${count} comments`} onClick={() => side.setOpen(true)}>
        <MessageSquare className="fc-i sm" />
        {count > 0 && <span className={cn("c", open ? "draft" : "sent")}>{count}</span>}
      </button>
    </div>
  );
}
