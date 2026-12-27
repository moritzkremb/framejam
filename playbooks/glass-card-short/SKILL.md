---
name: glass-card-short
description: Turn a raw talking-head recording into a vertical explainer where the speaker stays full frame the whole time and a frosted glass card over the lower half shows the real source behind each line - the document with the spoken line highlighted, a big number over it, app icons, a terminal, a fan of phone screens - with the odd full-frame blur for comparisons, charts and the closing line, and one white caption word at a time at the top. Built for news and "here's what this means" explainers. Includes the cut, a plan checker and a data-driven Hyperframes builder.
---

# Glass Card Short

> **How to use this playbook.** It's a recipe, not a set of rules: every format, length, pace and formula below is a
> default, and whatever the user asks for wins. Don't open with questions: use the defaults, build, and mention the
> defaults you chose in one line when you share the first render (ask only if something essential is missing, like the
> footage itself). The first render is the proposal, so there's no plan to approve first. Storyboards only when the
> user asks to see the shots first. Planning files the method mentions (`BRIEF.md`, `PLAN.md` and the like) are your
> own working notes: write them when they help you, never as a step for the user.

**In:** a raw recording of someone talking to camera about something with sources: a plan, a paper, a launch, a post.
Plus whatever screenshots, logos and clips the user has.
**Out:** a 1080×1920 video where the speaker never leaves the frame and the evidence sits right under their face:

| Layout | What it shows | Share of the runtime |
| --- | --- | --- |
| `card` | a frosted glass card over the lower half (y 1060–1800); inside it a `doc`, `media`, `logos`, `terminal`, `stack` or `text` | about 65–75% |
| `blur` | the whole frame blurred with `columns`, `bars` or a `statement` on it | 10–20% |
| `speaker` | just the speaker, between sections | 10–20%, never over 3 s at a time |

Captions: one word at a time, white bold, at the top (y 325), a few key words bigger. The look and every number
come from a measured reference: `references/reference-breakdown.md`.

## Defaults (the user's request overrides any of them)

- **Format.** 9:16, 1080×1920, 30 fps. Length: the story as told.
- **Show the source.** For every claim, the page it comes from: a screenshot of the real document, docs page, post or
  site, zoomed so the text reads on a phone, with the spoken line highlighted on its words. Capture public pages
  with the browser tool (a 2× screenshot of the content column; crop away navigation). Record every URL in
  `VERIFY.md`. Never fake a document, a result or a quote; a mockup is labelled as one in `VERIFY.md`, and
  generated images only when the user asks.
- **Numbers** go big over their source (`doc` → `badge`), changing in place when the next figure is read.
- **Named things** get their real logo (`logos`); the user's own earlier posts or videos go in a `stack`.
- **Blur** for comparisons (`columns`), real figures side by side (`bars`, only from a source) and the closing line
  or CTA (`statement`). At most a quarter of the runtime.
- **Captions: one word at a time** (`make_captions.py` default), `captionBig` for the 3–6 words that carry the story
  (a year, a number, the product).
- **Audio:** the voice only, levelled to −15 LUFS. Music only if the user brings or asks for it (`"music": {"src", "volume"}`).
- **Look.** Neutral defaults in `theme` (Inter, white glass, yellow highlighter). A picked FrameJam style or the
  user's own brand maps onto `theme` (font, ink, paper, highlight, corners); geometry and timing don't change.
- **Transcription.** Free and local (`references/transcription.md`); paid only with the user's OK.
- A request to make the video already allows local renders and capturing public pages; don't ask again.

Requirements: Python 3, ffmpeg, Node 22 (for `npx hyperframes`).
GSAP and the fonts ship with the template. If `npx hyperframes render` can't download its browser (a sandbox with
limited network), set `HYPERFRAMES_BROWSER_PATH` to an installed Chrome.

## Setup

```bash
npx -y hyperframes init my-explainer --example blank --resolution portrait --non-interactive
cp -R <playbook>/template/. my-explainer/       # build.py, edit.example.json, fonts, gsap.min.js
cp -R <playbook>/scripts my-explainer/scripts
mkdir -p my-explainer/{source,transcripts,working,renders,assets/vis,assets/logos}
```

Put the raw recording in `source/` (never modify it) and the user's media there too. If the Hyperframes skills are
installed use them for anything not covered here; otherwise `npx hyperframes docs`.

## Workflow

### 1. Look at everything

`ffprobe` every file, a contact sheet of the recording and of every supplied file
(`ffmpeg -i in.mp4 -vf "fps=1/5,scale=320:-1,tile=6x6" -frames:v 1 sheet.jpg`), one full-resolution frame of the
speaker: if the chin sits below y 1040, raise the crop with `speakerY` (lower values show more of the top) so the
card never covers the mouth.

### 2. Cut the speech

Same as a clean talking-head edit (details in `references/clean-cuts.md`):

1. Transcribe the raw recording (`references/transcription.md`).
2. `python3 scripts/prepare_edit.py --input source/raw.mp4 --transcript transcripts/source.words.json --out working/edit-01`.
3. Find earlier takes: read `working/edit-01/silence.transcript.json`, then the partial-retake audit (3–6 s excerpts
   around every sentence start and removed pause). Keep the last take; write `working/removals-01.json`.
4. `python3 scripts/prepare_edit.py ... --removals working/removals-01.json --out working/edit-02 --render`.
5. Check the joins (transcribe the cut and 3–6 s around each join; frames on both sides).
6. Copy `speech.mp4` to `assets/speech.mp4`; normalise the narration:
   `ffmpeg -i working/edit-02/speech.wav -af loudnorm=I=-15:TP=-1.5:LRA=11 -ar 48000 assets/speech-norm.wav`.
7. Transcribe `speech.wav` for edited-time words: `transcripts/edited.words.json`.

### 3. Sources

List every claim, number and named thing in the edited transcript. For each, get the real thing: the user's files
first, then the public source (screenshot of the page or document, official logo). Crop screenshots to the content;
keep them 1200–1800 px wide so the zoomed text stays sharp. Note the pixel box of every line you will highlight
(open the image at full size; a quick `ffmpeg -i page.png -vf crop=w:h:x:y check.png` confirms it). Remove private
details (names, emails, IDs) before using a screenshot.

### 4. Plan it and check it

Write `edit.json` (start from `edit.example.json`; every field is in `references/format.md`):

- **Something changes every 1–2 s**: a new card, or a change inside one (a highlight on the line being read, a number
  landing, an icon, a typed line). A beat may run to 6 s only when things keep landing inside it.
- **Start every beat on its word**, and every item on its word (`at` = the word's start in the edited transcript).
  A card is never empty: start a `logos`, `stack` or `terminal` beat on its first item's word.
- **Keep the glass up.** Consecutive card beats share one card and only swap what's inside; drop to `speaker` only
  between sections (1–3 s), so the card returning marks the next part.
- **Highlights are the read-along**: when the speaker reads or paraphrases a line of the source, that line gets a
  `mark` on its first word. Pan (`y`) so the marked line sits in the top half of the card.
- Open on the hook as a picture from frame 0: `media` with a `title`, or the document itself.
- End on a `blur` `statement` (the takeaway or the CTA word).

```bash
python3 scripts/make_captions.py --words transcripts/edited.words.json --breaks edit.json --out captions.json \
  --fix "cloud code=Claude Code"
python3 scripts/check_plan.py edit.json captions.json
```

`check_plan.py` fails on empty cards, items outside their beat, missing files, beats that are too long or short,
too much or too little overlay, too much blur, bare stretches over 3 s, slow picture changes and long or multi-word
captions. Fix every failure; each message says what and where. Thresholds are in `edit.json` → `checks`.

### 5. Build and look

```bash
python3 build.py                                     # edit.json + captions.json -> index.html
npx hyperframes check                                # 0 errors; caption contrast warnings over bright frames are expected
npx hyperframes snapshot --at <a time inside every beat, after its items land> --no-end --output snaps --describe false
```

Look at every snapshot at full size: the face is clear above the card, highlighted lines and numbers read on a
phone and sit in the top half of the card, icons aren't cropped (SVG wordmarks: `"fit": "contain"`), badges don't
cover the marked line (`"pos": "left"`/`"right"`), the blur content stays below the caption. Run one heavy job at a time.

### 6. Render and review

```bash
npx hyperframes render -o renders/draft-01.mp4
```

Check the mp4: 9:16, duration equals `edit.json` → `duration`, audio and video the same length, no black frames
(`ffmpeg -i renders/draft-01.mp4 -vf blackdetect=d=0.2 -f null -`), loudness −16 to −14 LUFS (`-af ebur128`),
a 1-frame-per-1.5 s contact sheet with no empty glass. Write `VERIFY.md` (beats, sources with URLs, removed takes
with reasons, checks and results, what wasn't verified, e.g. nobody listened). Then `open_review` with `videoPath`,
`wait_for_feedback`, change `edit.json`, re-render as `draft-02.mp4` and send it with `add_version` and a note.
Comments about the cut go back to step 2: new removals, then retime the plan through the new `final.edl.json`
and regenerate the captions.

## Quality bar

- The speaker is always on screen and the card never covers the mouth.
- Every claim shows its real source, and the line being said is highlighted as it's said.
- Something changes every 1–2 s; no empty glass, no bare stretch over 3 s.
- Captions match the words heard, one at a time, at the top.
- Speech: no dead air, no doubled phrase, last take of every line, −16 to −14 LUFS.
- `VERIFY.md` says what was checked, where every source came from and what wasn't verified.

## Files in this playbook

- `template/build.py`: `edit.json` + `captions.json` to `index.html` (speaker, glass card runs, blur runs, every kind, captions).
- `template/edit.example.json`: a 53 s plan that uses every card kind and two blur kinds.
- `template/fonts/`: Inter and Geist Mono (SIL Open Font License, texts included).
- `template/gsap.min.js`: GSAP 3.14.2 (GSAP standard license), loaded locally so renders need no network.
- `scripts/check_plan.py`: the plan checks; exits 1 on any failure.
- `scripts/prepare_edit.py`: the cut (silence pass, removals, frame-accurate render, retimed transcripts).
- `scripts/make_captions.py`: edited-time words to one-word captions (`captions.json`, `.srt`).
- `references/format.md`: geometry, every `edit.json` field, `theme` and `checks`.
- `references/reference-breakdown.md`: the measurements the defaults come from.
- `references/clean-cuts.md`, `references/transcription.md`: cutting and transcription details.
