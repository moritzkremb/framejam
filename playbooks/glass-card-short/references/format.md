# Format: geometry, edit.json and theme

## Geometry (1080×1920)

| Layer, bottom to top | Where |
| --- | --- |
| Speaker | full frame, `object-fit: cover`; `speakerY` (0–100, default 50) moves the crop up or down |
| Glass card | x 60–1020, y 1060–1800, radius 34; content inset 22 px (916×696) |
| Blur layer | full frame; content between y 500 and 1500 |
| Captions | centred at `theme.captionY` (325); nothing else above y 500 |

Platform UI: the top 220 px and the bottom strip (below about y 1700) are covered by the app's header and caption.
Keep what must be read (highlighted lines, numbers, icons) in the top 480 px of the card (y 1060–1540).

## edit.json

```json
{
  "duration": 52.97,
  "speaker": "assets/speech.mp4",
  "narration": "assets/speech-norm.wav",
  "speakerY": 50,
  "captionBig": ["2030", "hyperframes"],
  "theme": {},
  "checks": {},
  "beats": [
    { "start": 0.1, "layout": "card", "card": { "kind": "media", "src": "assets/vis/hook.jpg", "title": ["Germany wants to be", "an AI nation"] } },
    { "start": 2.4, "layout": "card", "card": { "kind": "doc", "src": "assets/vis/plan-p1.png", "zoom": 1.5, "y": [0, 160],
      "marks": [{ "box": [40, 166, 560, 60], "at": 3.1 }], "badge": [{ "text": "18", "at": 2.6 }] } },
    { "start": 8.2, "layout": "speaker" },
    { "start": 9.5, "layout": "blur", "blur": { "kind": "columns", "cols": [{ "head": "assets/vis/flag-us.png", "items": [{ "src": "assets/logos/openai.png", "label": "OpenAI", "at": 10.1 }] }] } }
  ]
}
```

A beat lasts until the next one starts (or set `"end"`). Times are seconds on the edited timeline; every `at` is
the start of its word in `transcripts/edited.words.json`. Consecutive `card` beats share one glass card (the
content swaps, the glass stays); consecutive `blur` beats share one blur layer.

### Card kinds

| Kind | Fields | Use for |
| --- | --- | --- |
| `doc` | `src` (png/jpg), `zoom` (1 = card width; 1.3–1.6 so text reads), `x`, `y` [from, to] image px at the card's top edge (pans over the beat), `marks` [{`box` [x, y, w, h] image px, `at`}], `badge` [{`text`, `at`, `pos` "left"/"right"}], `badgePos` | the source being read: a plan, a paper, a docs page, a post |
| `media` | `src` (image or video), `fit`, `pos`, `mediaStart`, `title` (string or lines: black on white pills at the top), `push` (slow zoom, default on) | the hook, a product clip, a photo |
| `logos` | `items` [{`src`, `label`, `at`, `fit`}]; 1–3 in a row at 230 px, 4–6 in two rows at 170 px; SVGs and `"fit": "contain"` get padding | naming tools, companies, models |
| `terminal` | `title`, `lines` [{`text`, `at`, `color`}] (keep lines under ~45 characters) | a prompt, a command, code |
| `stack` | `items` [{`src`, `at`, `mediaStart`, `pos`}] up to 4 portrait cards fanned out | posts, earlier videos, phone screens |
| `text` | `lines`, `mark` (part of a line to highlight), `markAt` | a short claim with no picture |

Find `marks` boxes by opening the screenshot at full size and reading pixel coordinates of the line (a contact sheet
or a quick crop with ffmpeg). `y` is the image row shown at the card's top; the card shows about
`696 / (916 × zoom / imageWidth)` image rows.

### Blur kinds

| Kind | Fields | Use for |
| --- | --- | --- |
| `columns` | `cols` [{`head` (image path or text), `items` [{`src`, `label`, `at`}]}], `headAt` | X vs Y vs Z comparisons, who has what |
| `bars` | `items` [{`label`, `value`, `display`, `src`, `at`}] | real figures side by side (only from a source) |
| `statement` | `lines`, `mark`, `markAt` | the one line the section lands on, the CTA |

## theme

| Field | Default | What |
| --- | --- | --- |
| `font`, `fontFile` | Inter, `assets/fonts/inter.woff2` | captions and all card text |
| `monoFont`, `monoFontFile` | Geist Mono | the terminal |
| `ink`, `paper` | `#1D1D1F`, `#FFFFFF` | text and page colour inside cards |
| `mark` | `rgba(255,196,40,0.55)` | highlighter |
| `glass`, `glassBlur`, `glassEdge` | `rgba(255,255,255,0.20)`, 26, `rgba(255,255,255,0.55)` | the card |
| `radius` | 34 | card corners |
| `blurPx`, `blurTint` | 30, `rgba(18,14,12,0.30)` | the blur takeover |
| `captionY`, `captionSize`, `captionBigSize`, `captionWeight`, `captionText`, `captionShadow` | 325, 66, 92, 700, white, soft shadow | captions |

A FrameJam style maps onto `theme`: its fonts, ink, paper, highlight and corner radius. Geometry and timing stay.

## checks (scripts/check_plan.py)

`emptyMax` 0.4, `beatMin` 0.6, `beatMax` 6.5, `coverMin` 0.55, `coverMax` 0.92, `blurMax` 0.25, `bareMax` 3.0,
`gapMedian` 2.0, `gapMax` 4.0, `capMax` 1.6. Set any of them in `edit.json` → `checks` when the user's taste differs.
