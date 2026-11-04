#!/usr/bin/env python3
"""Check edit.json before rendering. Exits 1 on any failure; every message says what and where.

  python3 scripts/check_plan.py edit.json [captions.json]

Rules (tunable in edit.json -> "checks"):
- beats are in order, don't overlap, use a known layout and kind, and every file they point at exists
- every timed item (logo, phone, mark, badge, terminal line, column tile, bar) lands inside its beat
- a card or blur never sits empty: something is in it within "emptyMax" s (0.4) of the beat start
- beats last "beatMin"-"beatMax" s (0.6-6.5)
- overlays (card + blur) cover "coverMin"-"coverMax" of the runtime (0.55-0.92); blur at most "blurMax" (0.25)
- no bare speaker stretch over "bareMax" s (3.0)
- picture changes (beat starts and every timed item): median gap at most "gapMedian" s (2.0), none over "gapMax" (4.0)
- captions: one or two words, never longer than "capMax" s (1.6)
"""
import json, statistics, sys
from pathlib import Path

DEFAULTS = {"emptyMax": 0.4, "beatMin": 0.6, "beatMax": 6.5, "coverMin": 0.55, "coverMax": 0.92, "blurMax": 0.25,
            "bareMax": 3.0, "gapMedian": 2.0, "gapMax": 4.0, "capMax": 1.6}
KINDS = {"card": {"doc", "media", "logos", "terminal", "stack", "text"}, "blur": {"columns", "bars", "statement"}}
# Kinds that show something at the beat start without a timed item.
SHOWS_AT_START = {"doc", "media", "text", "statement"}


def main():
    if len(sys.argv) < 2:
        raise SystemExit(__doc__)
    path = Path(sys.argv[1])
    root = path.resolve().parent
    e = json.loads(path.read_text())
    C = {**DEFAULTS, **e.get("checks", {})}
    dur = float(e["duration"])
    beats = e["beats"]
    fails = []

    def fail(msg):
        fails.append(msg)

    for f in (e.get("speaker"), e.get("narration")):
        if f and not (root / f).exists():
            fail(f"missing file {f}")
    for i, b in enumerate(beats):
        b.setdefault("id", f"b{i + 1:02d}")
        b.setdefault("end", beats[i + 1]["start"] if i + 1 < len(beats) else dur)
    for i, b in enumerate(beats):
        bid, s, t, lay = b["id"], float(b["start"]), float(b["end"]), b.get("layout")
        if i and s < beats[i - 1]["start"]:
            fail(f"{bid}: starts before the beat above it")
        if i and s < float(beats[i - 1]["end"]) - 1e-3:
            fail(f"{bid}: overlaps {beats[i - 1]['id']}")
        if lay not in ("card", "blur", "speaker"):
            fail(f"{bid}: unknown layout {lay}")
            continue
        if not C["beatMin"] <= t - s <= C["beatMax"] and lay != "speaker":
            fail(f"{bid} at {s:.2f}s: lasts {t - s:.2f}s (keep {C['beatMin']}-{C['beatMax']} s; split long ones)")
        if lay == "speaker":
            continue
        c = b.get(lay) or {}
        kind = c.get("kind")
        if kind not in KINDS[lay]:
            fail(f"{bid}: {lay} needs a kind from {sorted(KINDS[lay])}")
            continue
        srcs = [c.get("src")] + [x.get("src") for x in c.get("items", [])]
        srcs += [x.get("src") for col in c.get("cols", []) for x in col.get("items", [])]
        srcs += [col.get("head") for col in c.get("cols", []) if "." in str(col.get("head", ""))]
        for f in filter(None, srcs):
            if not (root / f).exists():
                fail(f"{bid}: missing file {f}")
        ats = [x.get("at") for x in c.get("items", [])] + [m.get("at") for m in c.get("marks", [])]
        badges = c.get("badge") or []
        ats += [x.get("at") for x in ([badges] if isinstance(badges, dict) else badges)]
        ats += [x.get("at") for x in c.get("lines", []) if isinstance(x, dict)]
        ats += [x.get("at") for col in c.get("cols", []) for x in col.get("items", [])]
        ats += [c.get("markAt"), c.get("headAt")]
        ats = [float(x) for x in ats if x is not None]
        for at in ats:
            if not s - 0.05 <= at <= t - 0.15:
                fail(f"{bid}: an item lands at {at:.2f}s, outside the beat {s:.2f}-{t:.2f}s")
        b["_ats"] = ats
        if kind not in SHOWS_AT_START:
            # Items without an "at" land right at the beat start; column heads at "headAt".
            firsts = [float(x.get("at", s)) for x in c.get("items", [])]
            firsts += [float(x.get("at", s)) for x in c.get("lines", []) if isinstance(x, dict)]
            firsts += [float(x.get("at", s)) for col in c.get("cols", []) for x in col.get("items", [])]
            if any(col.get("head") for col in c.get("cols", [])):
                firsts.append(float(c.get("headAt", s)))
            first = min(firsts, default=s)
            if first - s > C["emptyMax"]:
                fail(f"{bid} at {s:.2f}s: the {lay} is empty for {first - s:.2f}s; start the beat on the first item's word "
                     f"(or land an item by {s + C['emptyMax']:.2f}s)")

    over = [b for b in beats if b.get("layout") in KINDS]
    cover = sum(float(b["end"]) - float(b["start"]) for b in over) / dur
    blur = sum(float(b["end"]) - float(b["start"]) for b in over if b["layout"] == "blur") / dur
    if not C["coverMin"] <= cover <= C["coverMax"]:
        fail(f"overlays cover {cover:.0%} of the runtime (keep {C['coverMin']:.0%}-{C['coverMax']:.0%})")
    if blur > C["blurMax"]:
        fail(f"blur beats cover {blur:.0%} of the runtime (at most {C['blurMax']:.0%}; they're the accent, not the base)")

    edges = sorted({0.0, dur} | {float(b["start"]) for b in over} | {float(b["end"]) for b in over})
    for a, z in zip(edges, edges[1:]):
        mid = (a + z) / 2
        if not any(float(b["start"]) <= mid < float(b["end"]) for b in over) and z - a > C["bareMax"]:
            fail(f"{a:.2f}-{z:.2f}s: {z - a:.2f}s of bare speaker (at most {C['bareMax']} s)")

    changes = sorted({0.0} | {float(b["start"]) for b in beats} | {float(b["end"]) for b in beats}
                     | {x for b in beats for x in b.get("_ats", [])})
    gaps = [z - a for a, z in zip(changes, changes[1:]) if z - a > 0.05]
    if gaps:
        med, mx = statistics.median(gaps), max(gaps)
        if med > C["gapMedian"]:
            fail(f"median gap between picture changes is {med:.2f}s (at most {C['gapMedian']} s)")
        if mx > C["gapMax"]:
            i = gaps.index(mx)
            fail(f"{mx:.2f}s without a picture change (at most {C['gapMax']} s)")

    if len(sys.argv) > 2 and Path(sys.argv[2]).exists():
        caps = json.loads(Path(sys.argv[2]).read_text())
        caps = caps["captions"] if isinstance(caps, dict) else caps
        for c in caps:
            if len(c["text"].split()) > 2:
                fail(f"caption at {c['start']:.2f}s has {len(c['text'].split())} words: '{c['text']}' (one word at a time)")
            if c["end"] - c["start"] > C["capMax"]:
                fail(f"caption at {c['start']:.2f}s stays {c['end'] - c['start']:.2f}s (at most {C['capMax']} s)")

    print(json.dumps({"beats": len(beats), "cover": round(cover, 3), "blur": round(blur, 3),
                      "medianGap": round(statistics.median(gaps), 2) if gaps else None, "fails": len(fails)}))
    for f in fails:
        print("FAIL", f)
    sys.exit(1 if fails else 0)


if __name__ == "__main__":
    main()
