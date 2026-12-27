import { ChevronDown, ChevronLeft, ChevronRight, Clock, Copy, Download, History, Keyboard, Loader2, MessageSquare, X } from "lucide-react";
import { Popover } from "radix-ui";
import { useEffect, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { BackHeader } from "@/components/header";
import { Menu, MenuItem, MenuLabel, MenuSeparator } from "@/components/menu";
import { CommentList, whenLabel } from "@/components/review/comment-list";
import { Handoff } from "@/components/review/dock";
import type { ReviewState } from "@/components/review/use-review";
import { copyText, relativeTime, type Review, type ReviewComment, type ReviewVersion } from "@/lib/api";
import type { ReviewDataSource } from "@/lib/data-source";
import { useFullscreenContainer } from "@/lib/fullscreen";
import { cn, MOD_KEY } from "@/lib/utils";

/** Below this width the sidebar slides over the stage instead of taking a column. */
export const OVERLAY_BELOW = 720;

function readCollapsed() {
  try {
    return localStorage.getItem("framejam:sidebar") === "collapsed";
  } catch {
    return false;
  }
}

/** Open/closed state of the comments sidebar: remembered as a column, transient as an overlay. */
/** In full screen the sidebar has its own open state: it starts open and isn't saved. */
export function useSidebar(width: number, fullscreen = false) {
  const [collapsed, setCollapsed] = useState(readCollapsed);
  const [overlayOpen, setOverlayOpen] = useState(false);
  const [fullscreenOpen, setFullscreenOpen] = useState(true);
  const overlay = width > 0 && width < OVERLAY_BELOW;
  const open = fullscreen ? fullscreenOpen : overlay ? overlayOpen : !collapsed;
  const setOpen = (next: boolean) => {
    if (fullscreen) return setFullscreenOpen(next);
    if (overlay) return setOverlayOpen(next);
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
  return { overlay, open, setOpen, openForFullscreen: () => setFullscreenOpen(true) };
}

export type SidebarState = ReturnType<typeof useSidebar>;
export type SidebarTab = "comments" | "transcript";

/** A label and the keys that trigger it, shown one key per chip. */
export type Shortcut = [label: string, keys: string[]];

/**
 * Keyboard button that lists every shortcut; `?` opens it too. Mount one at a time, or `?` opens each. Pass `open`
 * and `onOpenChange` to keep the list open when another copy of the button takes over (leaving full screen).
 */
export function ShortcutsButton({ shortcuts, open: openProp, onOpenChange }: { shortcuts: Shortcut[]; open?: boolean; onOpenChange?(open: boolean): void }) {
  const container = useFullscreenContainer();
  const [ownOpen, setOwnOpen] = useState(false);
  const open = openProp ?? ownOpen;
  const setOpen = (next: boolean) => {
    setOwnOpen(next);
    onOpenChange?.(next);
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (e.key !== "?" || e.metaKey || e.ctrlKey || e.altKey || target?.closest?.("input, textarea, [contenteditable=true]")) return;
      e.preventDefault();
      setOpen(!open);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger asChild>
        <button type="button" className="fc-btn ghost icon sm" aria-label="Keyboard shortcuts" title="Keyboard shortcuts (?)">
          <Keyboard className="fc-i sm" />
        </button>
      </Popover.Trigger>
      <Popover.Portal container={container}>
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

/** Whether the comments left on the version before show on this one. */
export type PreviousToggle = { version: number; shown: boolean; onToggle(): void };

export function ReviewHeader({
  r,
  subline,
  shortcuts,
  onPickVersion,
  previous,
  fullscreen,
  shortcutsOpen,
  onShortcutsOpen,
}: {
  r: ReviewState;
  subline: string;
  shortcuts: Shortcut[];
  onPickVersion(n: number): void;
  previous?: PreviousToggle;
  /** Full screen shows its own shortcuts button and version menu, so these step aside. */
  fullscreen?: boolean;
  shortcutsOpen?: boolean;
  onShortcutsOpen?(open: boolean): void;
}) {
  const { review } = r;
  if (!review) return null;
  return (
    <BackHeader to="/" title={review.title} sub={subline}>
      {!fullscreen && <ShortcutsButton shortcuts={shortcuts} open={shortcutsOpen} onOpenChange={onShortcutsOpen} />}
      {!fullscreen && <VersionMenu r={r} onPickVersion={onPickVersion} previous={previous} />}
    </BackHeader>
  );
}

export function VersionMenu({ r, onPickVersion, previous }: { r: ReviewState; onPickVersion(n: number): void; previous?: PreviousToggle }) {
  const { review, version, latest } = r;
  if (!review || !version || !latest) return null;
  return (
    <Menu
      label="Versions and more"
      trigger={
        <button type="button" className="fc-btn sm" aria-label="Versions and more" data-testid="version-menu">
          v{version.number} <ChevronDown className="fc-i xs" />
        </button>
      }
    >
      <MenuLabel>Version</MenuLabel>
      {review.versions.map((v) => (
        <MenuItem
          key={v.number}
          checked={v.number === version.number}
          hint={v.number === latest.number ? "latest" : relativeTime(v.createdAt)}
          onSelect={() => onPickVersion(v.number)}
        >
          v{v.number}
          {v.note ? ` · ${v.note}` : ""}
        </MenuItem>
      ))}
      <MenuSeparator />
      {previous && (
        <MenuItem icon={<History className="fc-i sm" />} checked={previous.shown} onSelect={previous.onToggle}>
          Show comments from v{previous.version}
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
  );
}

/** Under the stage: the comment box while the round is open, the handoff once finished, or a bar on old versions. */
export function ReviewBottom({ r, comments, dock, onLatest }: { r: ReviewState; comments: ReviewComment[]; dock: ReactNode; onLatest(): void }) {
  const { review, version, isLatest, isOpen } = r;
  if (!review || !version) return null;
  if (!isLatest) {
    return (
      <div className="fc-oldbar">
        <Clock className="fc-i sm" />
        <span className="fc-grow">
          You're looking at <b>version {version.number}</b>.{" "}
          {version.sentAt ? `Its comments made version ${version.number + 1}.` : "Its review was never finished."}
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

export function ReviewSidebar({
  r,
  side,
  comments,
  selectedId,
  emptyState,
  label,
  footer,
  transcript,
  tab = "comments",
  onTab,
  onSelect,
  previous,
  actions,
  heading,
}: {
  r: ReviewState;
  side: SidebarState;
  comments: ReviewComment[];
  selectedId: string | null;
  emptyState: ReactNode;
  label?(c: ReviewComment): string;
  /** Beside the heading, or beside the hide button without one (the shortcuts and version menu, in full screen). */
  actions?: ReactNode;
  /** Above the tabs: the project title, in full screen. */
  heading?: { title: string; sub: string };
  /** Pinned under the comment list (the comment box, in full screen). */
  footer?: ReactNode;
  /** With a transcript the sidebar has two tabs: comments and the transcript. */
  transcript?: ReactNode;
  tab?: SidebarTab;
  onTab?(tab: SidebarTab): void;
  onSelect(c: ReviewComment): void;
  /** The comments made on the version before this one, listed under this version's own. */
  previous?: { version: number; comments: ReviewComment[] };
}) {
  if (!side.open) return null;
  const count = comments.length > 0 && <span className={cn("fc-count", r.isOpen ? "draft" : "sent")}>{comments.length}</span>;
  const showTranscript = Boolean(transcript) && tab === "transcript";
  return (
    <aside className={cn("fc-side", side.overlay && "overlay")} aria-label={showTranscript ? "Transcript" : "Comments"}>
      {heading && (
        <div className="fc-side-title">
          <div className="fc-grow">
            <div className="t fc-truncate">{heading.title}</div>
            <div className="s fc-truncate">{heading.sub}</div>
          </div>
          {actions}
        </div>
      )}
      <div className="fc-side-h">
        {transcript ? (
          <div className="fc-tabs" role="tablist">
            <button type="button" role="tab" aria-selected={!showTranscript} onClick={() => onTab?.("comments")}>
              Comments {count}
            </button>
            <button type="button" role="tab" aria-selected={showTranscript} onClick={() => onTab?.("transcript")}>
              Transcript
            </button>
          </div>
        ) : (
          <>
            <span className="fc-h3">Comments</span>
            {count}
          </>
        )}
        <span className="fc-grow" />
        {!heading && actions}
        <button type="button" className="fc-btn ghost icon sm round" aria-label="Hide comments" title={`Hide comments (${MOD_KEY}B)`} onClick={() => side.setOpen(false)}>
          {side.overlay ? <X className="fc-i sm" /> : <ChevronRight className="fc-i sm" />}
        </button>
      </div>
      <div className="fc-side-body">
        {showTranscript ? (
          transcript
        ) : comments.length ? (
          <CommentList
            comments={comments}
            editable={r.isOpen}
            selectedId={selectedId}
            label={label}
            imageUrl={(file) => r.data.imageUrl(r.review!.id, file)}
            onSelect={onSelect}
            onSave={r.saveComment}
            onDelete={r.deleteComment}
          />
        ) : r.isOpen ? (
          emptyState
        ) : (
          <p className="fc-caption" style={{ padding: "4px 2px" }}>
            No comments on this version.
          </p>
        )}
        {!showTranscript && previous && previous.comments.length > 0 && (
          <PreviousComments version={previous.version} comments={previous.comments} selectedId={selectedId} onSelect={onSelect} />
        )}
      </div>
      {footer && <div className="fc-side-foot">{footer}</div>}
    </aside>
  );
}

function PreviousComments({
  version,
  comments,
  selectedId,
  onSelect,
}: {
  version: number;
  comments: ReviewComment[];
  selectedId: string | null;
  onSelect(c: ReviewComment): void;
}) {
  return (
    <section className="fc-prev" aria-label={`Your comments on v${version}`}>
      <div className="fc-prev-h">Your comments on v{version}</div>
      <ol>
        {comments.map((c, i) => (
          <li key={c.id}>
            <button type="button" className={cn(selectedId === c.id && "is-active")} onClick={() => onSelect(c)}>
              <span className="fc-mark prev">{i + 1}</span>
              <span className="when">{whenLabel(c)}</span>
              <span className="body">{c.text}</span>
              {c.resolution?.note && <span className="reply">Agent: {c.resolution.note}</span>}
            </button>
          </li>
        ))}
      </ol>
    </section>
  );
}

export function CommentsRail({ side, count, open, top }: { side: SidebarState; count: number; open: boolean; top?: ReactNode }) {
  return (
    <div className="fc-rail">
      {top}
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
