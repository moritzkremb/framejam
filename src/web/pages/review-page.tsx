import { ChevronLeft, ChevronRight, Maximize, MessageSquarePlus, Minimize, MousePointerClick, MoveHorizontal, Pause, Play } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type MutableRefObject } from "react";
import { useParams } from "react-router-dom";
import { toast } from "sonner";
import { BackHeader } from "@/components/header";
import { Menu, MenuItem } from "@/components/menu";
import { FeedbackDock, type Anchor } from "@/components/review/dock";
import { whenLabel } from "@/components/review/comment-list";
import { Filmstrip, useTimelineZoom, ZoomControls, type Marker } from "@/components/review/filmstrip";
import { Player, type FloatingNote, type MediaController, type Pin } from "@/components/review/player";
import { CommentsRail, DownloadButton, ReviewBottom, ReviewHeader, ReviewSidebar, ShortcutsButton, useSidebar, VersionMenu, type PreviousToggle, type Shortcut, type SidebarTab } from "@/components/review/review-shell";
import { TranscriptionState, TranscriptPanel, useTranscript, useTranscription } from "@/components/review/transcript";
import { StoryboardReview } from "@/components/review/storyboard";
import { useReview, useWidth, type ReviewState } from "@/components/review/use-review";
import { isOffline, NotHere, Offline } from "@/components/states";
import { formatTime, type ReviewComment } from "@/lib/api";
import { localDataSource, type ReviewDataSource } from "@/lib/data-source";
import { cn, FINISH_KEYS, MOD_KEY, SHIFT_KEY } from "@/lib/utils";

const FPS = 30;
const RATES = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 3, 4];
const RATE_KEY = "framejam:rate";

function readRate() {
  try {
    const saved = Number(localStorage.getItem(RATE_KEY));
    return RATES.includes(saved) ? saved : 1;
  } catch {
    return 1;
  }
}
const PREVIOUS_KEY = "framejam:previous-comments";
const NONE: ReviewComment[] = [];

function readShowPrevious() {
  try {
    return localStorage.getItem(PREVIOUS_KEY) !== "hidden";
  } catch {
    return true;
  }
}
const SHORTCUTS: Shortcut[] = [
  ["Play or pause", ["Space"]],
  ["Slower or faster", ["<", ">"]],
  ["Normal speed, or back to your speed", ["S"]],
  ["Full screen", ["F"]],
  ["Show or hide comments", [MOD_KEY, "B"]],
  ["Comments or transcript", ["T"]],
  ["Previous or next frame", ["←", "→"]],
  ["Jump 1 second", [SHIFT_KEY, "←", "→"]],
  ["Previous or next comment", ["[", "]"]],
  ["Comment at this moment", ["C"]],
  ["Comment on the whole video", ["W"]],
  ["Add comment", ["↩"]],
  ["New line in a comment", [SHIFT_KEY, "↩"]],
  ["Finish review", [FINISH_KEYS]],
  ["Zoom the timeline (or pinch)", [MOD_KEY, "Scroll"]],
  ["Clear the selection", ["Esc"]],
  ["Show shortcuts", ["?"]],
];
/** How long a comment without a range stays on screen after its timestamp. */
const POINT_VISIBLE_FOR = 1.5;

function aspectLabel(w: number, h: number) {
  const r = w / h;
  if (Math.abs(r - 16 / 9) < 0.05) return "16:9";
  if (Math.abs(r - 9 / 16) < 0.05) return "9:16";
  if (Math.abs(r - 1) < 0.05) return "1:1";
  if (Math.abs(r - 4 / 5) < 0.05) return "4:5";
  return `${w}×${h}`;
}

/** Is the playhead at this comment? Ranges show for their span, point comments for a moment after. */
function isAt(c: ReviewComment, t: number) {
  if (c.wholeVideo) return false;
  if (c.endTime !== undefined) return t >= c.time - 0.05 && t <= c.endTime + 0.05;
  return t >= c.time - 0.15 && t <= c.time + POINT_VISIBLE_FOR;
}

/** Loads the review, then shows the video or storyboard view for the version on screen. */
export function ReviewPage({ data = localDataSource }: { data?: ReviewDataSource }) {
  const { id = "" } = useParams();
  const resumeTime = useRef(0);
  const r = useReview(id, data, () => {
    resumeTime.current = 0;
  });
  const { ref: rootRef, width } = useWidth<HTMLDivElement>();

  if (r.loadError && !r.review) {
    return (
      <div className="fc-rshell" ref={rootRef}>
        <BackHeader to="/" title="Project" />
        <main className="fc-main">
          {isOffline(r.loadError) ? (
            <Offline />
          ) : (
            <NotHere title={<>This project isn't <em>here</em></>} message="It may have been deleted, or the link is from another computer." />
          )}
        </main>
      </div>
    );
  }

  if (!r.review || !r.version || !r.latest) {
    return (
      <div className="fc-rshell" ref={rootRef}>
        <BackHeader to="/" title="Loading project" />
        <main className="fc-main">
          <div className="fc-skel" style={{ aspectRatio: "16 / 9", borderRadius: 14 }} />
          <div className="fc-skel" style={{ height: 56 }} />
        </main>
      </div>
    );
  }

  return (
    <div className="fc-rshell" ref={rootRef}>
      {r.version.panels?.length ? <StoryboardReview r={r} width={width} /> : <VideoReview r={r} width={width} resumeTime={resumeTime} />}
    </div>
  );
}

function VideoReview({ r, width, resumeTime }: { r: ReviewState; width: number; resumeTime: MutableRefObject<number> }) {
  const review = r.review!;
  const version = r.version!;
  const latest = r.latest!;
  const { data, isOpen, load } = r;
  const [ctrl, setCtrl] = useState<MediaController | null>(null);
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [rate, setRate] = useState(readRate);
  const rateRef = useRef(rate);
  // What S switches back to after it went to 1×.
  const lastRate = useRef(rate === 1 ? 2 : rate);
  const [anchor, setAnchor] = useState<Anchor>({ kind: "time" });
  const [whole, setWhole] = useState(false);
  const [text, setText] = useState("");
  const [images, setImages] = useState<string[]>([]);
  const [adding, setAdding] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [frameWidth, setFrameWidth] = useState(0);
  const boxRef = useRef<HTMLTextAreaElement>(null);
  const watchRef = useRef<HTMLDivElement>(null);
  const [nativeFullscreen, setNativeFullscreen] = useState(false);
  // Where the page may not go full screen (the Claude app, some embedded browsers), the review fills the window.
  const [fullWindow, setFullWindow] = useState(false);
  const fullscreen = nativeFullscreen || fullWindow;
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const side = useSidebar(width, fullscreen);
  const [sideTab, setSideTab] = useState<SidebarTab>("comments");
  const transcript = useTranscript(data, review.id, version);
  const transcription = useTranscription(data, review.id, version);
  const hasTranscriptTab = Boolean(transcript || transcription || version?.transcript);

  useEffect(() => {
    const onChange = () => {
      const on = Boolean(document.fullscreenElement) && document.fullscreenElement === watchRef.current;
      setNativeFullscreen(on);
      if (on) setFullWindow(false);
    };
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);


  // Follow the playhead.
  useEffect(() => {
    if (!ctrl) return;
    let raf = 0;
    const loop = () => {
      setTime(ctrl.getTime());
      setPlaying(ctrl.isPlaying());
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [ctrl]);

  const handleController = useCallback(
    (c: MediaController | null) => {
      setCtrl((prev) => {
        if (prev) resumeTime.current = prev.getTime();
        return c;
      });
      if (c && resumeTime.current) c.seek(Math.min(resumeTime.current, c.duration));
      c?.setRate(rateRef.current);
    },
    [resumeTime],
  );

  // Comments belong to the version they were written on.
  const comments = useMemo(
    () =>
      review.comments
        .filter((c) => c.version === version.number)
        .sort((a, b) => a.time - b.time || a.createdAt.localeCompare(b.createdAt)),
    [review, version],
  );
  const indexOf = useMemo(() => new Map(comments.map((c, i) => [c.id, i + 1])), [comments]);
  // What the user said about the version before, so they can jump to each spot and check the change.
  const allPrevious = useMemo(
    () =>
      review.comments
        .filter((c) => c.version === version.number - 1 && c.status !== "draft")
        .sort((a, b) => a.time - b.time || a.createdAt.localeCompare(b.createdAt)),
    [review, version],
  );
  const [showPrevious, setShowPrevious] = useState(readShowPrevious);
  const previous = showPrevious ? allPrevious : NONE;
  const previousToggle: PreviousToggle | undefined = allPrevious.length
    ? {
        version: version.number - 1,
        shown: showPrevious,
        onToggle: () => {
          setShowPrevious(!showPrevious);
          try {
            localStorage.setItem(PREVIOUS_KEY, showPrevious ? "hidden" : "shown");
          } catch {
            // Private windows may refuse storage; the choice still holds until reload.
          }
        },
      }
    : undefined;
  const prevIndexOf = useMemo(() => new Map(previous.map((c, i) => [c.id, i + 1])), [previous]);

  const duration = ctrl?.duration || 0;
  const zoom = useTimelineZoom(duration);

  // A previous version's comment shows on the frame only once the user picks it, so it doesn't crowd this version's.
  const here = [...comments.filter((c) => isAt(c, time)), ...previous.filter((c) => c.id === selectedId && isAt(c, time))];
  const numberOf = (c: ReviewComment) => indexOf.get(c.id) ?? prevIndexOf.get(c.id)!;
  const isPrevious = (c: ReviewComment) => c.version !== version.number || undefined;
  const pins: Pin[] = here
    .filter((c) => c.x !== undefined && c.y !== undefined)
    .map((c) => ({ id: c.id, index: numberOf(c), x: c.x!, y: c.y!, sent: c.status !== "draft", text: c.text, previous: isPrevious(c) }));
  const floating: FloatingNote[] = here
    .filter((c) => c.x === undefined || c.y === undefined)
    .map((c) => ({ id: c.id, index: numberOf(c), sent: c.status !== "draft", text: c.text, previous: isPrevious(c) }));

  const markers: Marker[] = [
    ...previous
      .filter((c) => !c.wholeVideo)
      .map((c) => ({
        id: c.id,
        index: prevIndexOf.get(c.id)!,
        time: c.time,
        endTime: c.endTime,
        sent: true,
        previous: true,
        title: `v${c.version} · ${whenLabel(c)}: ${c.text}`,
      })),
    ...comments.map((c) => ({ id: c.id, index: indexOf.get(c.id)!, time: c.time, endTime: c.endTime, whole: c.wholeVideo, sent: c.status !== "draft" })),
  ];
  /** Jumps to the closest comment before or after the playhead, on this version or the one before. */
  const jumpToComment = (dir: 1 | -1) => {
    const now = ctrl?.getTime() ?? time;
    const times = [...comments, ...previous].filter((c) => !c.wholeVideo).sort((a, b) => a.time - b.time);
    const next = dir > 0 ? times.find((c) => c.time > now + 0.05) : times.findLast((c) => c.time < now - 0.05);
    if (next) {
      selectComment(next);
      zoom.focus(next.time, next.endTime);
    }
  };

  const exitFullscreen = () => {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
  };
  const toggleFullscreen = () => {
    if (fullWindow) return setFullWindow(false);
    if (document.fullscreenElement) return exitFullscreen();
    side.openForFullscreen();
    const el = watchRef.current;
    if (!el?.requestFullscreen || !document.fullscreenEnabled) return setFullWindow(true);
    el.requestFullscreen().catch(() => setFullWindow(true));
    // The Claude app accepts the request but never settles it.
    setTimeout(() => {
      if (document.fullscreenElement !== el) setFullWindow(true);
    }, 500);
  };

  const focusBox = () => requestAnimationFrame(() => boxRef.current?.focus());

  const seek = (t: number) => {
    ctrl?.seek(t);
    setTime(t);
  };

  const step = (frames: number) => {
    if (!ctrl) return;
    ctrl.pause();
    seek(Math.max(0, Math.min(duration, ctrl.getTime() + frames / FPS)));
  };

  const togglePlay = () => {
    if (!ctrl) return;
    if (ctrl.isPlaying()) ctrl.pause();
    else ctrl.play();
  };

  const changeRate = (next: number) => {
    rateRef.current = next;
    if (next !== 1) lastRate.current = next;
    setRate(next);
    ctrl?.setRate(next);
    try {
      localStorage.setItem(RATE_KEY, String(next));
    } catch {
      /* private mode */
    }
  };
  const stepRate = (dir: 1 | -1) => {
    const i = RATES.indexOf(rateRef.current);
    changeRate(RATES[Math.min(RATES.length - 1, Math.max(0, i + dir))]);
  };

  const selectComment = (c: ReviewComment, opts: { openSidebar?: boolean } = {}) => {
    setSelectedId(c.id);
    if (opts.openSidebar) {
      side.setOpen(true);
      setSideTab("comments");
    }
    if (!c.wholeVideo) {
      ctrl?.pause();
      seek(c.time);
    }
  };
  const commentOnRange = (start: number, end: number) => {
    setAnchor({ kind: "range", time: start, endTime: end });
    setWhole(false);
    setSelectedId(null);
    focusBox();
  };

  const selectById = (cid: string) => {
    const c = review.comments.find((x) => x.id === cid);
    if (c) selectComment(c, { openSidebar: true });
  };

  const onFrameClick = (x: number, y: number) => {
    if (!ctrl || !isOpen) return;
    ctrl.pause();
    const t = ctrl.getTime();
    setAnchor({
      kind: "spot",
      time: t,
      x,
      y,
      thumbnailDataUrl: ctrl.captureFrame({ x, y }),
    });
    setWhole(false);
    setSelectedId(null);
    if (side.overlay) side.setOpen(false);
    focusBox();
  };

  const addComment = async () => {
    if (!text.trim() || adding) return;
    setAdding(true);
    try {
      const t = anchor.kind === "time" ? (ctrl?.getTime() ?? time) : anchor.time;
      const c = await data.addComment(review.id, {
        version: version.number,
        time: t,
        endTime: !whole && anchor.kind === "range" ? anchor.endTime : undefined,
        x: !whole && anchor.kind === "spot" ? anchor.x : undefined,
        y: !whole && anchor.kind === "spot" ? anchor.y : undefined,
        wholeVideo: whole || undefined,
        text,
        images: images.length ? images : undefined,
        thumbnailDataUrl: !whole && anchor.kind === "spot" ? anchor.thumbnailDataUrl : ctrl?.captureFrame(),
      });
      setText("");
      setImages([]);
      setAnchor({ kind: "time" });
      setWhole(false);
      setSelectedId(c.id);
      // Hand the keyboard back to the player so Space resumes playback.
      (document.activeElement as HTMLElement | null)?.blur();
      await load();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setAdding(false);
    }
  };

  const finish = async () => {
    if (text.trim()) await addComment();
    await r.finish();
  };

  // Esc leaves the full-window view, like real full screen. Capture runs before an open menu or popover closes, so
  // that Esc only closes it.
  useEffect(() => {
    if (!fullWindow) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !document.querySelector("[data-radix-popper-content-wrapper]")) setFullWindow(false);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [fullWindow]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (target.closest("input, textarea, [contenteditable=true]") || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === " " || e.key === "k") {
        e.preventDefault();
        togglePlay();
      } else if (e.key === "s" || e.key === "S") {
        e.preventDefault();
        changeRate(rateRef.current === 1 ? lastRate.current : 1);
      } else if (e.key === "<" || e.key === ">") {
        e.preventDefault();
        stepRate(e.key === ">" ? 1 : -1);
      } else if (e.key === "[" || e.key === "]") {
        e.preventDefault();
        jumpToComment(e.key === "]" ? 1 : -1);
      } else if (e.key === "f" || e.key === "F") {
        e.preventDefault();
        toggleFullscreen();
      } else if (e.key === "ArrowLeft" || e.key === ",") {
        e.preventDefault();
        step(e.shiftKey ? -FPS : -1);
      } else if (e.key === "ArrowRight" || e.key === ".") {
        e.preventDefault();
        step(e.shiftKey ? FPS : 1);
      } else if ((e.key === "c" || e.key === "C") && isOpen) {
        e.preventDefault();
        ctrl?.pause();
        focusBox();
      } else if ((e.key === "t" || e.key === "T") && hasTranscriptTab) {
        e.preventDefault();
        setSideTab((tab) => (tab === "transcript" && side.open ? "comments" : "transcript"));
        side.setOpen(true);
      } else if ((e.key === "w" || e.key === "W") && isOpen) {
        e.preventDefault();
        setWhole((on) => !on);
        focusBox();
      } else if (e.key === "Escape") {
        setAnchor({ kind: "time" });
        setSelectedId(null);
        if (side.overlay) side.setOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const src = data.videoUrl(review.id, version.number);
  const draftCount = comments.filter((c) => c.status === "draft").length;
  const subline = [
    review.versions.length > 1 ? `Version ${version.number} of ${review.versions.length}` : `Version ${version.number}`,
    duration ? formatTime(duration, false) : null,
    ctrl ? aspectLabel(ctrl.width, ctrl.height) : null,
    version.sentAt ? "review finished" : null,
  ]
    .filter(Boolean)
    .join(" · ");

  const pickVersion = (n: number) => {
    resumeTime.current = 0;
    setSelectedId(null);
    setAnchor({ kind: "time" });
    r.setActiveVersion(n);
  };

  const dock = (
    <FeedbackDock
      ref={boxRef}
      anchor={anchor}
      whole={whole}
      wholeKey="W"
      time={time}
      text={text}
      draftCount={draftCount}
      agentListening={Boolean(review.agentListening)}
      agentOutdated={Boolean(review.agentOutdated)}
      finishing={r.finishing}
      adding={adding}
      onText={setText}
      images={images}
      onImages={setImages}
      onClearAnchor={() => {
        setAnchor({ kind: "time" });
        focusBox();
      }}
      onWhole={(on) => {
        setWhole(on);
        focusBox();
      }}
      onAdd={() => void addComment()}
      onFinish={() => void finish()}
      beforeFinish={version.videoPath ? <DownloadButton data={data} review={review} version={version} /> : undefined}
    />
  );

  const bottom = <ReviewBottom r={r} comments={comments} dock={dock} onLatest={() => pickVersion(latest.number)} />;
  const bottomInSide = fullscreen && side.open && !side.overlay;
  // The page header isn't drawn in full screen, so its shortcuts and version menu sit at the top right instead.
  const fullscreenActions = fullscreen && (
    <>
      <ShortcutsButton shortcuts={SHORTCUTS} open={shortcutsOpen} onOpenChange={setShortcutsOpen} />
      <VersionMenu r={r} onPickVersion={pickVersion} previous={previousToggle} />
    </>
  );

  const emptyState = (
    <div className="fc-side-empty">
      <div className="fc-h3">No comments yet</div>
      <p>Pause anywhere and type in the box {bottomInSide ? "below" : "under the timeline"}, or point at exactly what you mean:</p>
      <div className="fc-ways">
        <div>
          <MousePointerClick className="fc-i sm" /> Click the video to mark a spot
        </div>
        <div>
          <MoveHorizontal className="fc-i sm" /> Drag across the filmstrip for a range
        </div>
        <div>
          <MessageSquarePlus className="fc-i sm" /> Comment at the current time <span className="fc-kbd">C</span>
        </div>
      </div>
    </div>
  );

  return (
    <>
      <ReviewHeader r={r} subline={subline} shortcuts={SHORTCUTS} onPickVersion={pickVersion} previous={previousToggle} fullscreen={fullscreen} shortcutsOpen={shortcutsOpen} onShortcutsOpen={setShortcutsOpen} />
      <div ref={watchRef} className={cn("fc-review", (!side.open || side.overlay) && "railed", fullWindow && "full-window")}>
        <div className="fc-stage" style={{ "--content-w": `${Math.max(frameWidth, 520)}px` } as CSSProperties}>
          <Player
            src={src}
            pins={pins}
            floating={floating}
            newPin={isOpen && !whole && anchor.kind === "spot" ? anchor : null}
            selectedId={selectedId}
            showHint={isOpen && comments.length === 0 && anchor.kind === "time" && !playing}
            interactive={isOpen}
            style={{ flex: "0 1 auto", width: "100%", aspectRatio: `${ctrl ? ctrl.width / ctrl.height : 16 / 9}`, minHeight: 160 }}
            onController={handleController}
            onFrameClick={onFrameClick}
            onPinClick={selectById}
            onFrameWidth={setFrameWidth}
          />
          <div className="fc-transport">
            <div className="fc-controls">
              <button type="button" className="fc-play" aria-label={playing ? "Pause" : "Play"} onClick={togglePlay} disabled={!ctrl}>
                {playing ? <Pause className="fc-i fill" /> : <Play className="fc-i fill" />}
              </button>
              <span className="fc-readout">
                {formatTime(time)} <span>/ {formatTime(duration)}</span>
              </span>
              <Menu
                label="Playback speed"
                align="start"
                trigger={
                  <button
                    type="button"
                    className={cn("fc-btn ghost sm fc-rate", rate !== 1 && "on")}
                    aria-label={`Playback speed ${rate}×`}
                    title="Playback speed (< > to change, S for normal)"
                    disabled={!ctrl}
                    data-testid="speed-menu"
                  >
                    {rate}×
                  </button>
                }
              >
                {[...RATES].reverse().map((r) => (
                  <MenuItem key={r} checked={r === rate} hint={r === 1 ? "normal" : undefined} onSelect={() => changeRate(r)}>
                    {r}×
                  </MenuItem>
                ))}
              </Menu>
              <span className="fc-grow" />
              <ZoomControls zoom={zoom} time={time} />
              <button type="button" className="fc-btn ghost icon sm round" aria-label="Previous frame" onClick={() => step(-1)}>
                <ChevronLeft className="fc-i sm" />
              </button>
              <button type="button" className="fc-btn ghost icon sm round" aria-label="Next frame" onClick={() => step(1)}>
                <ChevronRight className="fc-i sm" />
              </button>
              <button
                type="button"
                className="fc-btn ghost icon sm round"
                aria-label={fullscreen ? "Exit full screen" : "Full screen"}
                title={fullscreen ? "Exit full screen (F)" : "Full screen (F)"}
                onClick={toggleFullscreen}
                disabled={!ctrl}
              >
                {fullscreen ? <Minimize className="fc-i sm" /> : <Maximize className="fc-i sm" />}
              </button>
            </div>
            <Filmstrip
              duration={duration}
              time={time}
              zoom={zoom}
              markers={markers}
              range={isOpen && !whole && anchor.kind === "range" ? { start: anchor.time, end: anchor.endTime } : null}
              selectedId={selectedId}
              frameSource={version.videoPath ? data.videoUrl(review.id, version.number) : undefined}
              words={transcript?.words}
              canSelectRange={isOpen}
              wholeActive={isOpen && whole}
              onSeek={seek}
              onScrubStart={() => ctrl?.pause()}
              onRange={commentOnRange}
              onClearRange={() => setAnchor((a) => (a.kind === "range" ? { kind: "time" } : a))}
              onSelect={selectById}
            />
          </div>
          {!bottomInSide && bottom}
        </div>
        {(!side.open || side.overlay) && <CommentsRail side={side} count={comments.length} open={isOpen} top={fullscreenActions} />}
        <ReviewSidebar
          r={r}
          side={side}
          actions={side.overlay ? undefined : fullscreenActions}
          heading={fullscreen && !side.overlay ? { title: review.title, sub: subline } : undefined}
          comments={comments}
          selectedId={selectedId}
          emptyState={emptyState}
          footer={bottomInSide ? bottom : undefined}
          transcript={
            transcript ? (
              <TranscriptPanel
                transcript={transcript}
                time={time}
                playing={playing}
                canComment={isOpen}
                range={isOpen && !whole && anchor.kind === "range" ? { start: anchor.time, end: anchor.endTime } : null}
                onSeek={(t) => {
                  seek(t);
                  zoom.focus(t);
                  setAnchor((a) => (a.kind === "range" ? { kind: "time" } : a));
                }}
                onRange={(start, end) => {
                  ctrl?.pause();
                  seek(start);
                  zoom.focus(start, end);
                  commentOnRange(start, end);
                }}
              />
            ) : (
              transcription ? <TranscriptionState transcription={transcription} /> : version?.transcript && <div className="fc-transcript" />
            )
          }
          tab={sideTab}
          onTab={setSideTab}
          onSelect={(c) => selectComment(c)}
          previous={previous.length ? { version: version.number - 1, comments: previous } : undefined}
        />
      </div>
    </>
  );
}
