---
name: layout-switch-short
description: Turn a raw talking-head recording into a fast-cut vertical short that switches layout with the speech every two seconds or so - a 50/50 split with the idea acted out above the speaker, and animated scenes that take the whole screen, carried by one recurring mascot and one metaphor on a warm paper background, with small quiet captions. Real screenshots, footage, cut-outs and a step roadmap are there when the talk needs them. Includes the cut (pauses and earlier takes removed), a scene kit and a Hyperframes starter template. Works with the project's own video tool too.
---

# Dynamic Layout Short

> **How to use this playbook.** It's a recipe, not a set of rules: every format, length, pace and formula below is a
> default, and whatever the user asks for wins. Don't open with questions: use the defaults, build, and mention the
> defaults you chose in one line when you share the first render (ask only if something essential is missing, like the
> footage itself). The first render is the proposal, so there's no plan to approve first. Storyboards only when the
> user asks to see the shots first. Planning files the method mentions (`BRIEF.md`, `PLAN.md` and the like) are your
> own working notes: write them when they help you, never as a step for the user.

**In:** a raw recording of someone talking to camera (an explanation, a tool, a how-to), plus optional screenshots,
logos or clips of what they talk about.
**Out:** a 1080×1920 short where every beat of the speech gets the layout that fits it and something on screen
changes every 1.5–2.5 s. The two main layouts alternate most of the time:

| Layout | When |
| --- | --- |
| **split**: a scene (or a real picture) on top, the speaker below, 50/50 | the line is personal, a comment, or names a concrete thing; about half the video |
| **scene**: an animated scene fills the whole frame, no speaker | the idea itself in motion: one becomes many, they fight, a bracket, a countdown, a reveal; about 35–45% |
| **speaker**: the speaker alone, wide or punched in | rarely: a strong claim or the call to action, if the user wants their face full-screen |
| **visual** / **full**: real footage big or full-screen, the speaker cut out in front | an app in use or a real result that should take over |
| **roadmap** (split): the step list, a highlight sliding to the current step | only for an explicit numbered how-to |
| **title** (split): a hook headline | only when the user asks for a text hook |
| **words** (split): 1–3 big words landing as spoken | an abstract idea with no picture, the CTA keyword |

The look: a warm paper background (soft glow, faint rings and grid, slowly moving) shared by every beat, one pixel
mascot in the accent colour that acts out the story, soft white cards and coral bubbles with soft shadows, gold for
the payoff, a few dark stages (name reveal, arena, spotlight countdown) as punctuation, and small 1–3 word captions on
a translucent grey chip, no highlighted word. The pattern comes from a TikTok by @jackroberts____;
`references/reference-breakdown.md` has its timeline and the rules derived from it. The scene kit is in
`template/scenes/` (its README lists every scene and its params).

## Defaults (the user's request overrides any of them)

Work these out from the request and the files. Where nothing is said, use the default and keep going; ask only if something essential is missing.

- **The metaphor.** Before planning beats, write one sentence for the picture world the video lives in (a
  tournament, a kitchen, a factory line, a race) and what the mascot does in it. Every scene is a step in that world;
  it's what makes the short feel designed rather than decorated. Pick it from the speaker's own words.
- **The mascot.** The kit's pixel mascot in the accent colour by default. If the video is about a product with its
  own character or mark, use that (`"mascot": "assets/mascot.png"`, the user's file or the product's public asset).
- **Steps.** Only for an explicit numbered how-to: name the steps in 2–5 words each (max 6) for the roadmap.
- **Visuals.** Scenes are built, so most beats need no files. Real screenshots, logos and clips go in where the
  speaker names something concrete (record the source). Never fake a product screen or a result: a mocked-up UI
  (terminal, result card) must match what the speaker says and is labelled illustrative in the plan.
- **Tool.** If the project already renders with another tool, follow this method there, using the geometry in
  `references/layouts.md`; never convert the project. Say what the bundled template would have added (the
  data-driven build and checks). For a fresh project, use Hyperframes with the template in `template/`.
- **Look.** The template's default look is ready to use. Three styles are made for this playbook (Pop Zine, Midnight
  Glow, Mono Plex): when one is picked, `get_playbook` returns it as `styleForThisPlaybook`, and its
  `settings.theme` goes into edit.json as `theme` unchanged (the fonts are already in `template/fonts`). For any
  other FrameJam style (from `wait_for_pick`, or `get_preset` when the user names one), map it onto `theme` in edit.json (fields in `references/layouts.md`, "Look"): background
  colours, ink and accent, fonts (bundle the files and their license), caption pill, card radius. Layouts, timing and
  caption positions stay as described.
- **Transcription.** Free and local by default (`references/transcription.md`); paid only with the user's OK.
- **Music.** None unless asked. If asked: licensed or generated, 18–24 dB under the voice.
- **Rights.** Only the user's own footage and media they may use. Don't reuse the reference reel's footage, titles or
  exact colors.
- A request to make the video already allows local renders; don't ask again.

Requirements: Python 3 with NumPy, ffmpeg, Node 22 (for `npx hyperframes`).
GSAP and the fonts ship with the template. If `npx hyperframes render` can't download its browser (a sandbox with
limited network), set `HYPERFRAMES_BROWSER_PATH` to an installed Chrome.

## Setup

```bash
npx -y hyperframes init my-short --example blank --resolution portrait --non-interactive
cp -R <playbook>/template/. my-short/          # build.py, scenes/, edit.example.json, fonts, gsap.min.js, assets/grain.png
cp -R <playbook>/scripts my-short/scripts
mkdir -p my-short/{source,transcripts,working,assets/vis,renders}
```

Put the raw recording in `source/` (never modify it) and the user's media in `source/` too. If the Hyperframes
skills are installed use them for anything not covered here; otherwise `npx hyperframes docs`.

## Workflow

### 1. Look at everything

`ffprobe` every file. Contact sheets of the talking head and of every supplied file
(`ffmpeg -i in.mp4 -vf "fps=1/5,scale=320:-1,tile=6x6" -frames:v 1 sheet.jpg`), then 1 s sheets and full-resolution
frames of promising parts. Note what each file can show and where.

### 2. Cut the speech

Same as a clean talking-head edit (details in `references/clean-cuts.md`):

1. Transcribe the raw recording (`references/transcription.md`).
2. `python3 scripts/prepare_edit.py --input source/raw.mp4 --transcript transcripts/source.words.json --out working/edit-01`
   (silence pass, fast settings).
3. Find earlier takes: read `working/edit-01/silence.transcript.json`, then the partial-retake audit (3–6 s excerpts
   around every sentence start and removed pause). Keep the last take; write `working/removals-01.json`.
4. `python3 scripts/prepare_edit.py ... --removals working/removals-01.json --out working/edit-02 --render`.
5. Check the joins (transcribe the cut and 3–6 s around each join; frames on both sides).
6. Copy `speech.mp4` to `assets/speech.mp4`; normalise the narration:
   `ffmpeg -i working/edit-02/speech.wav -af loudnorm=I=-15:TP=-1.5:LRA=11 -ar 48000 assets/speech-norm.wav`.
7. Transcribe `speech.wav` for edited-time words: `transcripts/edited.words.json`.

### 3. Plan the beats

Read the edited transcript and split it into beats at phrase boundaries. Give each beat a layout using the table above
and these rules (`references/reference-breakdown.md` shows them in a real reel):

- **Pace: something changes every 1.5–2.5 s** (about 30–40 beats a minute); nothing static longer than ~2.5 s. A
  beat may run to ~4 s only if something moves inside it: rows ticking, a count, cards landing, a `focus` zoom, a
  screen recording playing.
- **Switch on the first word** of the phrase that motivates the change (its start time in the edited transcript),
  and time things inside a scene to words too (`params.at`: "100 Claudes" is when the grid appears).
- **Alternate split and scene.** The idea in motion → **scene** (the frame belongs to the picture); a personal line,
  a reaction or a named thing → **split** with a scene or a real picture on top. Never more than two scenes in a row,
  so the face comes back every few seconds. About 50–55% split, 35–45% scene, speaker alone rarely.
- Open on the problem or the promise as a picture from frame 0 (a split or scene, no title card), unless the user
  asks for a text hook (**title**).
- **Dark stages** (`reveal`, `countdown`, `versus` with `dark`) are punctuation: the name reveal and 1–3 big moments.
  Everything else stays in the warm paper world.
- Real things stay real: a named product gets its logo (`item` with `img`, or `reveal` with `logo`), a real result
  or app gets its screenshot or clip in a split card.
- Never the same scene twice in a row; vary the scenes, but keep the same mascot and world.
- End on the payoff picture (the winner, the result) and the CTA as a split or a `words` beat with the keyword.
- Numbered how-tos may still use **roadmap** for "step N"; speaker beats alternate wide (`"zoom": 1.0`) and punched
  in (1.12–1.18).

Write the plan as `edit.json` (start from `template/edit.example.json`; every beat has `start` in edited seconds,
`layout` and its fields; visual and scene options are listed at the top of `build.py`, the scenes in
`template/scenes/README.md`). Check it: `python3 scripts/check_pacing.py edit.json` lists every hold over 2.5 s; fix
them or make sure something moves inside them. When no included scene fits a line, write a new one in `scenes/`
(copy the closest, follow the README's stage rules).

Then prepare each real visual. Cards take the media's own shape, so crop each screenshot to the one panel or section
that's being talked about (`ffmpeg -ss T -i screen.mp4 -frames:v 1 -vf crop=w:h:x:y assets/vis/name.png`): text
should end up at least ~22 px tall in the 960 px wide card, and wide crops (1.3:1 to 2:1) read best. Remove stray
mouse cursors and anything private (account IDs, tokens, emails). Trim clips to the beat length plus a little and
mute them. Give cards a 2–3 word `label` and the UI's own `bg` colour.

If the user wants to see the plan first, show it: one still per beat in
`working/storyboard/01-....png` (a snapshot or the picture with the layout name written on it), `open_review` with
`panelsDir`, and adjust before building.

### 4. Cut-outs and captions

```bash
python3 scripts/make_cutouts.py --edit edit.json          # visual and full beats; local background removal
python3 scripts/make_captions.py --words transcripts/edited.words.json --breaks edit.json \
  --out captions.json --fix "cloud code=Claude Code"
```

`make_cutouts.py` writes `assets/cutouts/<beat>.webm` and fills in each beat's `cutout`. Re-run it with `--force`
after a beat's start or end changes. Captions are 1–3 words, never across a beat start, on a small grey chip (the
spoken word only lights up when the theme sets `captionActive`).

### 5. Build and check

```bash
python3 build.py                # edit.json + captions.json -> index.html
npx hyperframes check           # must show 0 errors; fix contrast and overlap warnings
npx hyperframes snapshot --at <one time inside every beat> --describe false
```

Snapshot one time inside every beat, after its scene's key moment (`params.at`), plus a moment after each `focus`
zoom. Look at every snapshot: scene content inside the stage zone and not touching the caption, the mascot and props
big enough to read on a phone, face fully
visible and not cut by the seam in split beats (tune `speakerY`), punched-in faces not cropped, caption clear of the
mouth and the cut-out's hair, card text readable on a phone (crop tighter if not), label chips not covering content,
zooms not cutting text lines on both sides, roadmap highlight on the right step, nothing important in the top
220 px, the bottom 380 px or the right 120 px between y 1100 and 1700.

### 6. Render and review

```bash
npx hyperframes render -o renders/draft-01.mp4
```

Check the file: duration equals the cut; audio and video lengths agree; no black frames
(`ffmpeg -i r.mp4 -vf blackdetect=d=0.1 -an -f null -`); loudness -14 to -16 LUFS integrated
(`ffmpeg -i r.mp4 -af ebur128=framelog=quiet -f null -`). Read contact sheets at 2 frames a second
(`ffmpeg -i r.mp4 -vf "fps=2,scale=180:-1,tile=10x6" sheet-%02d.jpg`): the picture should visibly change every few
frames, with no run of identical frames longer than ~5 (2.5 s) unless footage is playing. Then `open_review` with `videoPath`, `wait_for_feedback`,
change `edit.json` / captions / visuals, rebuild, render `draft-02.mp4` and send it with `add_version` and a note.
Comments about the cut itself go back to step 2 (new removals, new edit folder), after which every beat time has to be
moved through the new `final.edl.json`, the cut-outs re-made and the captions regenerated.

## Quality bar

- The layout always fits the words: the idea is acted out while it's said, the named thing is on screen while it's named.
- One world: the same mascot, background and metaphor from the first beat to the last; dark stages only for the big moments.
- A change every 1.5–2.5 s on average; split and scene alternate, the face back every few seconds; hard cuts only
  between layouts; nothing static longer than ~2.5 s.
- It looks designed: scenes inside the stage zone and big enough for a phone, the background moving, coral for the
  character and bubbles, gold only for the payoff, screenshots in cards cropped to what matters.
- The speaker's face is never cut by the seam or covered; cut-outs have clean edges (no room showing around the hair).
- Captions match the words heard, 1–3 words, never stale across a cut, small and readable on every layout.
- Speech: no dead air, no doubled phrase, last take of every line, -14 to -16 LUFS.
- `VERIFY.md` lists the beat plan, removed takes with reasons, checks run and anything not verified (e.g. no listening).

## Files in this playbook

- `template/build.py`: builds a Hyperframes `index.html` from `edit.json` + `captions.json` (all eight layouts,
  scenes, background, cards, focus zooms, galleries, roadmap slab, punch-ins, captions, theme, deterministic GSAP
  timeline). `python3 build.py --help`.
- `template/scenes/`: the scene kit (`kit.js`: mascot, trophy, checks, pop/bob/type/count helpers) and 11 scenes;
  `README.md` explains the stage, params and how to write a new one.
- `template/edit.example.json`: a 53 s, 24-beat plan in the default look (split and scene alternating) to copy from.
- `template/fonts/`: Inter and Geist Mono for the default look, plus Bricolage Grotesque, Anton, Share Tech
  Mono, IBM Plex Sans and IBM Plex Mono for other styles (SIL Open Font License, texts included);
  `template/assets/grain.png`: the grain texture.
- `template/gsap.min.js`: GSAP 3.14.2 (GSAP standard license), loaded locally so renders need no network.
- `scripts/prepare_edit.py`: the cut (silence pass, removals, frame-accurate render, retimed transcripts).
- `scripts/check_pacing.py`: beats, changes per second and every hold over 2.5 s in a plan.
- `scripts/make_captions.py`: edited-time words to 1–3 word captions with word times (`captions.json`, `.srt`).
- `scripts/make_cutouts.py`: speaker cut-outs for visual and full beats with `npx hyperframes remove-background`.
- `references/layouts.md`: pacing, exact geometry of every layout, transitions, captions, theme fields.
- `references/reference-breakdown.md`: second-by-second breakdown of the reference short and the rules taken from it.
- `references/clean-cuts.md`, `references/transcription.md`: cutting and transcription details.
