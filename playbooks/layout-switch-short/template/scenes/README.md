# Scenes

A scene is a small HTML + GSAP snippet that acts out one idea: the mascot multiplying, two of them fighting, a
bracket filling up, a name reveal on a dark stage. Use one on a `split` beat (it fills the top half) or a `scene`
beat (it fills the whole frame, no speaker):

```json
{ "start": 6.6, "layout": "scene", "scene": "scenes/multiply.html", "params": { "count": 100, "at": 7.1, "label": "100" } }
```

## The stage

Every snippet is laid out on a 1080×960 stage. Keep content inside **stage x 80–1000 and y 200–880**. In split the
stage is the top half as is; in scene it's placed at y 180 and scaled 1.1, so the same snippet works in both and the
caption fits under it (y ≈ 1260). Override per beat with `"sceneTop"` / `"sceneScale"`.

A `<section data-part="bleed">…</section>` block fills the whole layout area behind the stage (the top half in split,
the full frame in scene): use it for a dark arena, spotlights or a photo backdrop. Everything else is stage markup.

## Script

`<script>` blocks run once at load, inside a function with:

| Name | What it is |
| --- | --- |
| `S`, `E`, `D` | beat start, end and duration in edited seconds |
| `P` | the beat's `params` object |
| `root`, `q(sel)` | the scene's wrapper element and a scoped `querySelectorAll` |
| `tl` | the paused master timeline: add tweens at absolute times (`S + 0.3`, or a word time from `P`) |
| `FJ` | the kit (`kit.js`): `bot(size, color)`, `trophy(size)`, `check(size)`, `make(parent, html)`, `pop`, `out`, `bob`, `hop`, `shake`, `type`, `count`, `fromTo` |

Rules: use classes plus `q()` (or ids with `{{id}}`, which becomes the beat id) so a scene can appear twice; build
repeated elements in the script; tween with `FJ.fromTo` when an element is tweened more than once (it handles
`immediateRender`); never use `tl.call` or `Math.random()` (seeking must be exact). Colours come from the theme as CSS
variables: `--ink`, `--on-ink`, `--accent`, `--accent2`, `--accent-ink`, `--card`, `--base`, `--radius`, `--font`,
`--label-font`. In SVG use `style="fill:var(--accent)"`, not the `fill` attribute.

## The mascot

`FJ.bot()` draws a pixel character in the accent colour. One mascot carries the whole video: it multiplies, fights,
wins, asks the question. Set `"mascot": "assets/mascot.png"` in edit.json to swap it for the video's own character
(the product's mascot, a logo mark, a cut-out); every scene then uses that image.

## Included

| File | Shows | Params |
| --- | --- | --- |
| `answer.html` | the mascot answers: loading dots, then a card (plain, bad = red with "!", good = gold with a star) | `kind`, `at`, `lines` |
| `multiply.html` | one mascot becomes a grid of up to 100 | `count`, `at`, `label` |
| `versus.html` | pairs face off with VS chips, clash, losers drop | `pairs`, `at`, `knockout`, `dark` |
| `bracket.html` | a knockout bracket draws up to a trophy, the winner's path turns gold | `rounds`, `at`, `win` |
| `countdown.html` | dark game-show stage, spotlights, LED board counting down as the crowd shrinks | `steps` [{at, n}], `crowd` |
| `results.html` | a result card whose rows tick green checks | `title`, `sub`, `rows`, `at`, `gap` or `ats` |
| `terminal.html` | a terminal window typing a command | `title`, `prompt`, `text`, `at`, `until` |
| `reveal.html` | the name reveal: dark stage, rays, mascot or logo, huge title | `title`, `sub`, `at`, `logo` |
| `bubble.html` | a big speech bubble with a symbol or short word | `symbol`, `at`, `mascot` |
| `cards.html` | a fan of 3–5 colourful option cards | `cards` [{title, text, color}], `at`, `gap`, `mascot` |
| `item.html` | the mascot next to a thing (logo, image, emoji or word tile) landing with a burst | `img` / `emoji` / `text`, `at`, `burst` |

Write a new snippet when no included one fits the line: copy the closest one, keep the stage rules and one idea per
scene. Results, numbers and product UI in a scene must be true or labelled illustrative in the plan.
