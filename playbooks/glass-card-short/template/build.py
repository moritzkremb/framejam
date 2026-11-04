#!/usr/bin/env python3
"""Build index.html (a Hyperframes composition) from edit.json and captions.json.

The speaker fills the frame the whole time. One-word captions sit at the top. Each beat picks a layout:

  card      a frosted glass card over the lower half (x 60-1020, y 1060-1800) shows one thing; consecutive card
            beats keep the same glass and swap what's inside it
  blur      the whole frame blurs behind the content (comparisons, charts, a statement); captions stay on top
  speaker   just the speaker

A card beat has "card": {"kind": ..., ...}:
  doc       "src" (png/jpg screenshot of a page or document), "y": [top, top] in image px (pans between them over
            the beat), "x" and "zoom" (1 = card width), "marks": [{"box": [x, y, w, h], "at": t}] yellow highlights
            in image px, "badge": [{"text": "80 %", "at": t}, ...] a big number over the top left that changes in place
  media     "src" (image or video), "fit" ("cover"/"contain"), "pos", "mediaStart", "title" (headline pill on top)
  logos     "items": [{"src", "label", "at"}] app-icon tiles landing one by one
  terminal  "title", "lines": [{"text", "at", "color"}] typed in line by line
  stack     "items": [{"src", "at", "mediaStart"}] portrait phone cards fanned out
  text      "lines", "mark" (word to highlight), "markAt"
A blur beat has "blur": {"kind": ...}:
  columns   "cols": [{"head": src or text, "items": [{"src", "label", "at"}]}], "headAt"
  bars      "items": [{"label", "value", "display", "src", "at"}]
  statement "lines", "mark", "markAt"

Times are seconds on the edited timeline. Run `python3 build.py`, then `npx hyperframes check`,
`npx hyperframes snapshot --at ...` and `npx hyperframes render`.
"""
import argparse, html, json, re, subprocess
from pathlib import Path

W, H = 1080, 1920
CARD = (60, 1060, 960, 740)
PAD = 22
INNER = (CARD[0] + PAD, CARD[1] + PAD, CARD[2] - 2 * PAD, CARD[3] - 2 * PAD)
DEFAULT_THEME = {
    "font": "Inter",
    "fontFile": "assets/fonts/inter.woff2",
    "monoFont": "Geist Mono",
    "monoFontFile": "assets/fonts/geist-mono-latin-wght-normal.woff2",
    "ink": "#1D1D1F",
    "paper": "#FFFFFF",
    "mark": "rgba(255,196,40,0.55)",
    "glass": "rgba(255,255,255,0.20)",
    "glassBlur": 26,
    "glassEdge": "rgba(255,255,255,0.55)",
    "radius": 34,
    "blurPx": 30,
    "blurTint": "rgba(18,14,12,0.30)",
    "captionY": 325,
    "captionSize": 66,
    "captionBigSize": 92,
    "captionWeight": 700,
    "captionText": "#FFFFFF",
    "captionShadow": "0 2px 14px rgba(0,0,0,.45)",
}
VIDEO_EXT = (".mp4", ".webm", ".mov", ".m4v")
KINDS = {"card": {"doc", "media", "logos", "terminal", "stack", "text"}, "blur": {"columns", "bars", "statement"}}


def esc(s):
    return html.escape(str(s), quote=True)


def num(x):
    return f"{float(x):.3f}".rstrip("0").rstrip(".")


_dims = {}


def media_size(root, src):
    if src not in _dims:
        out = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height",
                              "-of", "csv=p=0", str(root / src)], capture_output=True, text=True).stdout.strip()
        try:
            w, h = (int(x) for x in out.split(",")[:2])
        except ValueError:
            raise SystemExit(f"Can't read the size of {src} (is ffprobe installed and the file a png/jpg/video?)")
        _dims[src] = (w, h)
    return _dims[src]


def media_el(el_id, src, start, dur, media_start=0, fit="cover", pos="50% 50%", cls="media"):
    style = f"object-fit:{fit};object-position:{pos}"
    if src.lower().endswith(VIDEO_EXT):
        return (f'<video id="{el_id}" class="clip {cls}" src="{esc(src)}" data-start="{num(start)}" data-duration="{num(dur)}" '
                f'data-media-start="{num(media_start)}" data-track-index="3" muted playsinline style="{style}"></video>')
    return f'<img id="{el_id}" class="{cls}" src="{esc(src)}" alt="" style="{style}">'


def mark_html(line, mark, mid):
    if mark and mark.lower() in line.lower():
        i = line.lower().index(mark.lower())
        a, m, b = line[:i], line[i:i + len(mark)], line[i + len(mark):]
        return f'{esc(a)}<span class="hl"><span class="hl-bg" id="{mid}"></span><span class="hl-t">{esc(m)}</span></span>{esc(b)}'
    return esc(line)


def icon_cls(it):
    """App icons fill their tile; wordmarks and SVG logos sit inside it with some padding."""
    fit = it.get("fit") or ("contain" if str(it["src"]).lower().endswith(".svg") else "cover")
    return "pad" if fit == "contain" else ""


def fit_font(lines, max_px, width, em=0.56):
    longest = max((len(x) for x in lines), default=1)
    return int(min(max_px, width / (em * max(longest, 1))))


def runs_of(beats, layout):
    """Consecutive beats of one layout share one glass card or one blur layer."""
    out = []
    for b in beats:
        if b["layout"] != layout:
            continue
        if out and abs(out[-1][-1]["end"] - b["start"]) < 1e-3:
            out[-1].append(b)
        else:
            out.append([b])
    return out


def main():
    here = Path(__file__).resolve().parent
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--edit", default=str(here / "edit.json"))
    ap.add_argument("--captions", default=str(here / "captions.json"))
    ap.add_argument("--out", default=str(here / "index.html"))
    a = ap.parse_args()

    root = Path(a.edit).resolve().parent
    e = json.loads(Path(a.edit).read_text())
    T = {**DEFAULT_THEME, **e.get("theme", {})}
    dur = float(e["duration"])
    beats = sorted(e["beats"], key=lambda b: b["start"])
    for i, b in enumerate(beats):
        b.setdefault("id", f"b{i + 1:02d}")
        b.setdefault("end", beats[i + 1]["start"] if i + 1 < len(beats) else dur)
        if b["layout"] not in ("card", "blur", "speaker"):
            raise SystemExit(f"Beat {b['id']}: unknown layout {b['layout']}")
        if b["layout"] in KINDS:
            kind = (b.get(b["layout"]) or {}).get("kind")
            if kind not in KINDS[b["layout"]]:
                raise SystemExit(f"Beat {b['id']}: {b['layout']} needs a kind from {sorted(KINDS[b['layout']])}")
    caps = json.loads(Path(a.captions).read_text()) if Path(a.captions).exists() else []
    caps = caps["captions"] if isinstance(caps, dict) else caps
    big_words = {w.lower() for w in e.get("captionBig", [])}
    R = int(T["radius"])
    body, js = [], []

    def pop(sel, at, frm="scale:.6,opacity:0", d=0.3, ease="back.out(2)"):
        js.append(f"tl.fromTo('{sel}',{{{frm}}},{{scale:1,opacity:1,x:0,y:0,duration:{d},ease:'{ease}'}},{num(at)});")

    def hl_js(mid, at):
        js.append(f"tl.fromTo('#{mid}',{{scaleX:0}},{{scaleX:1,duration:.3,ease:'power3.out'}},{num(at)});")

    sy = e.get("speakerY", 50)
    body.append(f'<video id="spk" class="clip" src="{esc(e["speaker"])}" data-start="0" data-duration="{num(dur)}" '
                f'data-track-index="0" muted playsinline style="object-position:50% {sy}%"></video>')
    body.append(f'<audio id="narration" class="clip" src="{esc(e.get("narration", e["speaker"]))}" data-start="0" '
                f'data-duration="{num(dur)}" data-track-index="10" data-volume="{e.get("narrationVolume", 1)}"></audio>')
    if e.get("music"):
        m = e["music"]
        body.append(f'<audio id="music" class="clip" src="{esc(m["src"])}" data-start="0" data-duration="{num(dur)}" '
                    f'data-track-index="11" data-volume="{m.get("volume", 0.1)}"></audio>')

    # Glass frame per run of card beats, blur layer per run of blur beats: they enter once and leave once.
    for k, run in enumerate(runs_of(beats, "card")):
        s, t = run[0]["start"], run[-1]["end"]
        body.append(f'<div id="glass{k}" class="clip glass" data-start="{num(s)}" data-duration="{num(t - s)}" data-track-index="2"></div>')
        js.append(f"tl.fromTo('#glass{k}',{{y:90,opacity:0,scale:.96}},{{y:0,opacity:1,scale:1,duration:.26,ease:'power3.out'}},{num(s)});")
        if t < dur - 0.05:
            js.append(f"tl.to('#glass{k}',{{y:50,opacity:0,duration:.14,ease:'power2.in'}},{num(t - 0.14)});")
    for k, run in enumerate(runs_of(beats, "blur")):
        s, t = run[0]["start"], run[-1]["end"]
        body.append(f'<div id="blur{k}" class="clip blurov" data-start="{num(s)}" data-duration="{num(t - s)}" data-track-index="2"></div>')
        js.append(f"tl.fromTo('#blur{k}',{{opacity:0}},{{opacity:1,duration:.22,ease:'power2.out'}},{num(s)});")
        if t < dur - 0.05:
            js.append(f"tl.to('#blur{k}',{{opacity:0,duration:.16,ease:'power2.in'}},{num(t - 0.16)});")

    first_in_run = {r[0]["id"] for r in runs_of(beats, "card")}
    for b in beats:
        s, t, lay, bid = float(b["start"]), float(b["end"]), b["layout"], b["id"]
        d = t - s
        if lay == "speaker":
            continue
        c = b[lay]
        kind = c["kind"]
        inner = []
        cls = f"content {lay}-c k-{kind}"
        if lay == "card":
            ix, iy, iw, ih = INNER
            box = f"left:{ix}px;top:{iy}px;width:{iw}px;height:{ih}px"
            if kind == "doc":
                mw, mh = media_size(root, c["src"])
                sc = iw * float(c.get("zoom", 1)) / mw
                yv = c.get("y") or [0]
                y0, y1 = float(yv[0]), float(yv[-1])
                x0 = float(c.get("x", 0))
                marks = "".join(
                    f'<i class="mk" id="mk-{bid}-{j}" style="left:{m["box"][0] * sc:.1f}px;top:{m["box"][1] * sc:.1f}px;'
                    f'width:{m["box"][2] * sc:.1f}px;height:{m["box"][3] * sc:.1f}px"></i>' for j, m in enumerate(c.get("marks", [])))
                inner.append(f'<div class="paper"><div class="doc" id="doc-{bid}" style="width:{mw * sc:.1f}px;height:{mh * sc:.1f}px;'
                             f'left:{-x0 * sc:.1f}px"><img src="{esc(c["src"])}" alt="">{marks}</div></div>')
                js.append(f"tl.fromTo('#doc-{bid}',{{y:{-y0 * sc:.1f}}},{{y:{-y1 * sc:.1f},duration:{num(max(d, 0.1))},ease:'sine.inOut'}},{num(s)});")
                for j, m in enumerate(c.get("marks", [])):
                    hl_js(f"mk-{bid}-{j}", m["at"])
                badges = c.get("badge") or []
                badges = [badges] if isinstance(badges, dict) else badges
                for j, bg in enumerate(badges):
                    side = "left" if bg.get("pos", c.get("badgePos", "right")) == "left" else "right"
                    inner.append(f'<div class="badge" id="bd-{bid}-{j}" style="{side}:26px">{esc(bg["text"])}</div>')
                    at = float(bg.get("at", s))
                    pop(f"#bd-{bid}-{j}", at, "scale:.7,opacity:0", .26)
                    if j + 1 < len(badges):
                        js.append(f"tl.set('#bd-{bid}-{j}',{{opacity:0}},{num(badges[j + 1]['at'])});")
            elif kind == "media":
                el = media_el(f"md-{bid}", c["src"], s, d, c.get("mediaStart", 0), c.get("fit", "cover"), c.get("pos", "50% 50%"))
                title = ""
                if c.get("title"):
                    lines = c["title"] if isinstance(c["title"], list) else [c["title"]]
                    fs = fit_font(lines, 64, iw - 120)
                    title = '<div class="mtitle">' + "".join(f'<span style="font-size:{fs}px">{esc(x)}</span>' for x in lines) + "</div>"
                inner.append(f'<div class="paper"><div class="push" id="ps-{bid}">{el}</div>{title}</div>')
                if c.get("push", True):
                    js.append(f"tl.fromTo('#ps-{bid}',{{scale:1}},{{scale:1.06,duration:{num(d)},ease:'none'}},{num(s)});")
            elif kind == "logos":
                items = c["items"]
                n = len(items)
                per_row = n if n <= 3 else (n + 1) // 2
                size = 230 if n <= 3 else 170
                rows = [items[i:i + per_row] for i in range(0, n, per_row)]
                tiles = "".join('<div class="lrow">' + "".join(
                    f'<div class="ltile" id="lt-{bid}-{rows_i * per_row + j}"><div class="licon" style="width:{size}px;height:{size}px">'
                    f'<img src="{esc(it["src"])}" alt="" class="{icon_cls(it)}"></div>' + (f'<span class="llab">{esc(it["label"])}</span>' if it.get("label") else "") + "</div>"
                    for j, it in enumerate(r)) + "</div>" for rows_i, r in enumerate(rows))
                inner.append(f'<div class="lwrap">{tiles}</div>')
                for j, it in enumerate(items):
                    pop(f"#lt-{bid}-{j}", it.get("at", s + 0.08 + 0.18 * j), "scale:.5,opacity:0,y:30", .34)
            elif kind == "terminal":
                lines = c.get("lines", [])
                rows = "".join(f'<div class="tl" id="tl-{bid}-{j}" style="color:{esc(ln.get("color", "#E8E8E8"))}">{esc(ln["text"])}</div>'
                               for j, ln in enumerate(lines))
                inner.append(f'<div class="term"><div class="tbar"><i></i><i></i><i></i><span>{esc(c.get("title", "Terminal"))}</span></div>'
                             f'<div class="tbody">{rows}</div></div>')
                for j, ln in enumerate(lines):
                    at = float(ln.get("at", s + 0.15 + 0.35 * j))
                    js.append(f"tl.fromTo('#tl-{bid}-{j}',{{clipPath:'inset(0 100% 0 0)',opacity:1}},{{clipPath:'inset(0 0% 0 0)',"
                              f"duration:{min(0.7, 0.02 * len(ln['text']) + 0.05):.2f},ease:'none'}},{num(at)});")
            elif kind == "stack":
                items = c["items"][:4]
                n = len(items)
                cw_, ch_ = 268, 476
                gap = min(290, (iw - cw_) / max(1, n - 1)) if n > 1 else 0
                x_start = (iw - (cw_ + gap * (n - 1))) / 2
                rot = {1: [0], 2: [-5, 5], 3: [-7, 0, 7], 4: [-9, -3, 3, 9]}[n]
                for j, it in enumerate(items):
                    el = media_el(f"sk-{bid}-{j}-m", it["src"], s, d, it.get("mediaStart", 0), "cover", it.get("pos", "50% 30%"))
                    inner.append(f'<div class="phone" id="sk-{bid}-{j}" style="left:{x_start + gap * j:.0f}px;top:{(ih - ch_) / 2 + abs(rot[j]) * 3:.0f}px;'
                                 f'width:{cw_}px;height:{ch_}px;transform:rotate({rot[j]}deg)">{el}</div>')
                    at = it.get("at", s + 0.06 + 0.16 * j)
                    js.append(f"tl.fromTo('#sk-{bid}-{j}',{{y:120,opacity:0,rotation:0}},{{y:0,opacity:1,rotation:{rot[j]},duration:.34,ease:'back.out(1.6)'}},{num(at)});")
            elif kind == "text":
                lines = c["lines"]
                fs = fit_font(lines, 96, iw - 100)
                spans = "".join(f'<span style="font-size:{fs}px">{mark_html(x, c.get("mark"), f"tx-{bid}-{j}")}</span>' for j, x in enumerate(lines))
                inner.append(f'<div class="paper ptext">{spans}</div>')
                for j, x in enumerate(lines):
                    if c.get("mark") and c["mark"].lower() in x.lower():
                        hl_js(f"tx-{bid}-{j}", c.get("markAt", s + 0.35))
            body.append(f'<div id="c-{bid}" class="{cls}" style="{box}">{"".join(inner)}</div>')
            if bid in first_in_run:
                js.append(f"tl.fromTo('#c-{bid}',{{y:90,opacity:0,scale:.96}},{{y:0,opacity:1,scale:1,duration:.26,ease:'power3.out'}},{num(s)});")
            else:
                js.append(f"tl.fromTo('#c-{bid}',{{opacity:0,scale:.975}},{{opacity:1,scale:1,duration:.14,ease:'power2.out'}},{num(s)});")
            nxt = next((x for x in beats if x["start"] >= t - 1e-3 and x is not b), None)
            if t < dur - 0.05 and not (nxt and nxt["layout"] == "card" and abs(nxt["start"] - t) < 1e-3):
                js.append(f"tl.to('#c-{bid}',{{y:50,opacity:0,duration:.14,ease:'power2.in'}},{num(t - 0.14)});")
        else:
            if kind == "columns":
                cols = c["cols"]
                n = len(cols)
                colw = 920 / n
                head_at = c.get("headAt", s + 0.1)
                for ci, col in enumerate(cols):
                    cx = 80 + colw * ci + colw / 2
                    head = col.get("head")
                    if head:
                        hid = f"hd-{bid}-{ci}"
                        if re.search(r"\.(png|jpe?g|svg|webp|gif)$", str(head), re.I):
                            inner.append(f'<div class="chead" id="{hid}" style="left:{cx - 90:.0f}px;top:520px"><img src="{esc(head)}" alt=""></div>')
                        else:
                            inner.append(f'<div class="chead ctext" id="{hid}" style="left:{cx - 140:.0f}px;top:520px">{esc(head)}</div>')
                        pop(f"#{hid}", col.get("at", head_at + 0.08 * ci), "scale:.6,opacity:0", .28)
                    for j, it in enumerate(col.get("items", [])):
                        iid = f"ci-{bid}-{ci}-{j}"
                        inner.append(f'<div class="ctile" id="{iid}" style="left:{cx - 95:.0f}px;top:{660 + j * 270}px"><div class="licon" style="width:190px;height:190px">'
                                     f'<img src="{esc(it["src"])}" alt="" class="{icon_cls(it)}"></div>' + (f'<span class="clab">{esc(it["label"])}</span>' if it.get("label") else "") + "</div>")
                        pop(f"#{iid}", it.get("at", head_at + 0.3 + 0.12 * (ci + j * n)), "scale:.5,opacity:0,y:30", .32)
            elif kind == "bars":
                items = c["items"]
                n = len(items)
                vmax = max(float(x["value"]) for x in items) or 1
                bw = min(200, 760 / n)
                gap = (900 - bw * n) / max(1, n - 1) if n > 1 else 0
                x0 = 90 if n > 1 else (W - bw) / 2
                base, hmax = 1400, 680
                for j, it in enumerate(items):
                    h = max(10, hmax * float(it["value"]) / vmax)
                    bx = x0 + j * (bw + gap)
                    at = it.get("at", s + 0.15 + 0.25 * j)
                    icon = f'<img src="{esc(it["src"])}" alt="">' if it.get("src") else ""
                    inner.append(f'<div class="bar" id="br-{bid}-{j}" style="left:{bx:.0f}px;top:{base - h:.0f}px;width:{bw:.0f}px;height:{h:.0f}px"></div>'
                                 f'<div class="bval" id="bv-{bid}-{j}" style="left:{bx - 40:.0f}px;top:{base - h - 92:.0f}px;width:{bw + 80:.0f}px">{esc(it.get("display", it["value"]))}</div>'
                                 f'<div class="blab" style="left:{bx - 40:.0f}px;top:{base + 18}px;width:{bw + 80:.0f}px">{icon}<span>{esc(it.get("label", ""))}</span></div>')
                    js.append(f"tl.fromTo('#br-{bid}-{j}',{{scaleY:0}},{{scaleY:1,duration:.5,ease:'power3.out'}},{num(at)});")
                    pop(f"#bv-{bid}-{j}", at + 0.3, "scale:.6,opacity:0", .26)
            elif kind == "statement":
                lines = c["lines"]
                fs = fit_font(lines, 120, 920)
                spans = "".join(f'<span style="font-size:{fs}px">{mark_html(x, c.get("mark"), f"st-{bid}-{j}")}</span>' for j, x in enumerate(lines))
                inner.append(f'<div class="stmt">{spans}</div>')
                for j, x in enumerate(lines):
                    if c.get("mark") and c["mark"].lower() in x.lower():
                        hl_js(f"st-{bid}-{j}", c.get("markAt", s + 0.4))
            body.append(f'<div id="c-{bid}" class="{cls}">{"".join(inner)}</div>')
            js.append(f"tl.fromTo('#c-{bid}',{{opacity:0}},{{opacity:1,duration:.16,ease:'power2.out'}},{num(s)});")
        # Content wrappers are untimed (timed videos sit inside them), so the timeline hides them after the beat.
        js.append(f"tl.set('#c-{bid}',{{opacity:0}},{num(t)});")

    for i, cap in enumerate(caps):
        s, t = float(cap["start"]), float(cap["end"])
        big = cap["text"].strip().lower().strip(".,!?\"'") in big_words
        size = T["captionBigSize"] if big else T["captionSize"]
        body.append(f'<div id="cap-{i}" class="clip cap" data-start="{num(s)}" data-duration="{num(t - s - 0.002)}" data-track-index="5" '
                    f'style="top:{T["captionY"] - 60}px"><span id="ci-{i}" style="font-size:{size}px;font-weight:{800 if big else T["captionWeight"]}">{esc(cap["text"])}</span></div>')
        js.append(f"tl.fromTo('#ci-{i}',{{scale:.9}},{{scale:1,duration:.1,ease:'back.out(2)'}},{num(s)});")

    # An element tweened more than once: only its earliest fromTo may render the "from" state up front.
    seen = set()
    for i, line in enumerate(js):
        m = re.match(r"tl\.fromTo\('([^']+)'", line)
        if m:
            if m.group(1) in seen:
                js[i] = line.replace("},{", "},{immediateRender:false,", 1)
            seen.add(m.group(1))

    cx, cy, cw, ch = CARD
    css = f"""
@font-face{{font-family:'{T["font"]}';src:url('{T["fontFile"]}') format('woff2');font-weight:100 900;font-style:normal}}
@font-face{{font-family:'{T["monoFont"]}';src:url('{T["monoFontFile"]}') format('woff2');font-weight:100 900;font-style:normal}}
*{{margin:0;padding:0;box-sizing:border-box}}
html,body{{width:{W}px;height:{H}px;overflow:hidden;background:#000}}
#root{{position:relative;width:100%;height:100%;overflow:hidden;background:#000;font-family:'{T["font"]}',sans-serif;color:{T["ink"]}}}
#spk{{position:absolute;left:0;top:0;width:{W}px;height:{H}px;object-fit:cover;z-index:1}}
.glass{{position:absolute;left:{cx}px;top:{cy}px;width:{cw}px;height:{ch}px;border-radius:{R}px;background:{T["glass"]};
-webkit-backdrop-filter:blur({T["glassBlur"]}px) saturate(1.25);backdrop-filter:blur({T["glassBlur"]}px) saturate(1.25);
box-shadow:inset 0 0 0 1.5px {T["glassEdge"]},0 40px 80px -30px rgba(0,0,0,.45);z-index:3}}
.blurov{{position:absolute;left:0;top:0;width:{W}px;height:{H}px;background:{T["blurTint"]};
-webkit-backdrop-filter:blur({T["blurPx"]}px);backdrop-filter:blur({T["blurPx"]}px);z-index:3}}
.content{{position:absolute;z-index:4;opacity:0}}
.blur-c{{left:0;top:0;width:{W}px;height:{H}px}}
.paper{{position:absolute;inset:0;border-radius:{R - PAD + 6}px;overflow:hidden;background:{T["paper"]};box-shadow:0 12px 30px -14px rgba(0,0,0,.35)}}
.doc{{position:absolute;top:0}}
.doc img{{position:absolute;left:0;top:0;width:100%;height:100%;display:block}}
.mk{{position:absolute;display:block;background:{T["mark"]};mix-blend-mode:multiply;border-radius:4px;transform-origin:0% 50%}}
.badge{{position:absolute;top:26px;padding:6px 26px 10px;background:#fff;border-radius:22px;font-size:128px;font-weight:800;letter-spacing:-.04em;line-height:1;color:{T["ink"]};box-shadow:0 18px 40px -16px rgba(0,0,0,.45)}}
.push{{position:absolute;inset:0}}
.media{{position:absolute;left:0;top:0;width:100%;height:100%;display:block}}
.mtitle{{position:absolute;left:0;right:0;top:34px;display:flex;flex-direction:column;align-items:center}}
.mtitle span{{display:block;background:#fff;color:{T["ink"]};font-weight:800;letter-spacing:-.025em;line-height:1.08;padding:6px 22px 9px;border-radius:16px;margin-top:-6px;white-space:nowrap}}
.lwrap{{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:34px}}
.lrow{{display:flex;gap:46px;justify-content:center}}
.ltile,.ctile{{display:flex;flex-direction:column;align-items:center;gap:14px}}
.ctile{{position:absolute;width:190px}}
.licon{{border-radius:24%;background:#fff;overflow:hidden;display:flex;align-items:center;justify-content:center;box-shadow:0 18px 40px -14px rgba(0,0,0,.45)}}
.licon img{{width:100%;height:100%;object-fit:cover;display:block}}
.licon img.pad{{object-fit:contain;padding:16%}}
.llab,.clab{{font-size:34px;font-weight:700;color:{T["ink"]};background:rgba(255,255,255,.9);padding:5px 16px 7px;border-radius:999px;white-space:nowrap;box-shadow:0 8px 20px -10px rgba(0,0,0,.4)}}
.term{{position:absolute;inset:0;border-radius:{R - PAD + 6}px;overflow:hidden;background:#151517;box-shadow:0 12px 30px -14px rgba(0,0,0,.5)}}
.tbar{{height:56px;display:flex;align-items:center;gap:12px;padding:0 22px;background:#222226;color:#9a9aa0;font-family:'{T["monoFont"]}',monospace;font-size:22px}}
.tbar i{{width:16px;height:16px;border-radius:50%;background:#ff5f57}} .tbar i:nth-child(2){{background:#febc2e}} .tbar i:nth-child(3){{background:#28c840}}
.tbar span{{margin-left:12px}}
.tbody{{padding:26px 30px;font-family:'{T["monoFont"]}',monospace;font-size:30px;line-height:1.5}}
.tl{{white-space:pre;overflow:hidden;opacity:0}}
.phone{{position:absolute;border-radius:34px;overflow:hidden;background:#111;box-shadow:0 0 0 5px #fff,0 30px 60px -20px rgba(0,0,0,.55)}}
.ptext{{display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;padding:40px}}
.ptext span,.stmt span{{display:block;font-weight:800;letter-spacing:-.035em;line-height:1.04;white-space:nowrap}}
.stmt{{position:absolute;left:60px;right:60px;top:560px;height:700px;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;color:#fff}}
.hl{{position:relative;display:inline-block}}
.hl-bg{{position:absolute;left:-.08em;right:-.08em;top:.1em;bottom:.02em;background:{T["mark"]};border-radius:.1em;transform-origin:0% 50%}}
.stmt .hl-bg{{mix-blend-mode:normal;opacity:.9}}
.hl-t{{position:relative}}
.chead{{position:absolute;width:180px;height:110px;display:flex;align-items:center;justify-content:center}}
.chead img{{max-width:100%;max-height:100%;border-radius:8px;box-shadow:0 10px 24px -10px rgba(0,0,0,.5)}}
.chead.ctext{{width:280px;font-size:52px;font-weight:800;color:#fff;letter-spacing:-.02em}}
.bar{{position:absolute;background:rgba(255,255,255,.92);border-radius:22px 22px 6px 6px;transform-origin:50% 100%;box-shadow:0 20px 40px -18px rgba(0,0,0,.5)}}
.bval{{position:absolute;text-align:center;font-size:64px;font-weight:800;color:#fff;letter-spacing:-.03em;text-shadow:0 2px 14px rgba(0,0,0,.35)}}
.blab{{position:absolute;display:flex;align-items:center;justify-content:center;gap:12px;font-size:30px;font-weight:600;color:rgba(255,255,255,.9)}}
.blab img{{width:52px;height:52px;border-radius:12px;object-fit:cover}}
.cap{{position:absolute;left:0;width:{W}px;height:120px;display:flex;align-items:center;justify-content:center;z-index:20}}
.cap span{{display:block;color:{T["captionText"]};letter-spacing:-.015em;line-height:1;white-space:nowrap;text-shadow:{T["captionShadow"]}}}
"""
    page = f"""<!doctype html>
<html lang="en" data-resolution="portrait">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width={W}, height={H}">
<script src="https://cdn.jsdelivr.net/npm/gsap@3.14.2/dist/gsap.min.js"></script>
<style>{css}</style>
</head>
<body>
<div id="root" data-composition-id="main" data-start="0" data-duration="{num(dur)}" data-width="{W}" data-height="{H}">
{chr(10).join(body)}
</div>
<script>
const tl = gsap.timeline({{ paused: true }});
{chr(10).join(js)}
window.__timelines["main"] = tl;
tl.seek(0);
</script>
</body>
</html>
"""
    Path(a.out).write_text(page)
    print(f"Wrote {a.out}: {len(beats)} beats, {len(caps)} captions, {dur:.2f}s")


if __name__ == "__main__":
    main()
