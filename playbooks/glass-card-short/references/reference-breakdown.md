# Reference breakdown

Source: @floknowsai on TikTok (https://vm.tiktok.com/ZGdXMHkpL/), 80 s, 1080×1920 at 60 fps, about −20 LUFS, voice only.
A German news explainer ("Germany wants to be an AI nation by 2030"): the speaker reads a government plan and
shows the plan itself while he talks. The defaults in this playbook come from these measurements.

## The frame

- **The speaker never leaves.** Full frame, static camera, no punch-ins, no split screen. Head and shoulders sit in
  the upper half; the card covers his chest and hands, never his face.
- **The glass card.** One frosted panel over the lower half: x 60–1020, y about 1060 to the bottom edge, corners
  about 34 px, a thin light edge, a strong background blur. The thing being discussed sits inside it, usually on a
  white page inset by about 20 px. Between beats the card stays and its content swaps (nearly a hard cut); the card
  itself only slides in after a bare-speaker moment and leaves before the next one.
- **The blur takeover.** For comparisons the whole frame blurs (strong blur, darkened a little) and the content sits
  on it: three flags as column heads, then app icons landing one by one under each country; a bar chart (286 vs 294
  vs 3.9); later a row of steps. The caption stays at the top. About 10–15% of the runtime.
- **Captions.** One word at a time, white, bold sans (about 64 px, Inter-like), soft shadow, no box, centred at
  y ≈ 325. A few key words ("2030", "Erfolg", a brand name) are bigger. Nothing else is ever at the top.

## What goes in the card (in order of how often)

1. **The document itself**: a screenshot of the plan's pages and tables, zoomed so the text reads on a phone,
   panning slowly down the page. The line being read gets a yellow highlighter (multiply blend) as it's spoken.
2. **A big number over the document**: "18 Maßnahmen", "80 %", then "55 %" replacing it in place on the next figure,
   on a white box in a top corner of the card.
3. **App icons**: rounded white tiles landing one by one (Claude Code, then Codex next to it; Ollama, Hugging Face).
4. **A terminal** with the agent's prompt, typed in.
5. **Phone cards**: three portrait screenshots of his own earlier videos fanned out, popping in one per word.
6. **A web page**: the institute's site, the EU AI Act page.
7. **A title on a picture** for the hook: "Deutschland wird KI-Nation" in black on white pills over the flag.

## Rhythm

- A new card or a change inside one (highlight, number, icon) about every 1–2 s; the median gap between picture
  changes is under a second. The longest plain-speaker stretch is about 3 s.
- Overlays (card or blur) are up about 85% of the runtime; bare speaker only between sections.
- Every change starts on its word: the highlight on the first word of the line, the number on the number, the icon
  on the name.

## Rules this playbook takes from it

- The speaker stays full frame and the face stays clear: the card starts at y 1060.
- Show the source, not an illustration of it: a screenshot of the real page, with the spoken line highlighted.
- Numbers go big over the source they come from, and change in place.
- One word of caption at a time at the top, nothing else up there.
- Blur the frame only for comparisons, charts and the closing line; at most a quarter of the runtime.
- A card is never empty: the beat starts on the word of its first item.
