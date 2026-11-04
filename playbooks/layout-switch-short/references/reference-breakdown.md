# How the reference short is built

Reference: a 45 s, 1080×1920, 30 fps TikTok by Jack Roberts (@jackroberts____) about Arena, a free Claude Code skill
that runs 100 copies of Claude in a knockout tournament (https://vm.tiktok.com/ZGdXMthDf/). Talking to camera, with
the picture changing every 1.7 s on average (26 changes in 45 s). Use this breakdown to learn the pattern; never copy
its footage, characters, text or exact colours. The playbook's own look is in `references/layouts.md`.

## What makes it work

- **Two layouts, back and forth.** About half the time a 50/50 split (the idea above, the speaker below, the seam at
  y 960), the other half an animated scene filling the whole frame with no speaker. No speaker-only beats, no title
  card, no step list. The face comes back every few seconds, so it still feels personal.
- **One character, one metaphor.** A small pixel mascot (the product's own) acts out every idea, and the whole
  story is one metaphor (a tournament): one answer, then 100 copies, a colosseum, pairs fighting, a bracket, a
  game-show countdown 100 → 50 → 25 → 1, a trophy. Each new line is the next step of the same little world.
- **Calm, warm world.** A cream background with a soft warm glow, faint concentric rings and faint grid lines that
  continue across split and scene. Coral is the main colour, gold is the payoff (the winning answer, the trophy,
  the winner's path). Soft 3D-ish objects (gift box, cards, speech bubbles) with soft shadows.
- **Dark stages as punctuation.** Three moments switch to a dark stage: a colosseum photo for "fight to the death",
  the name reveal with light rays, and a spotlit platform for the countdown.
- **Real UI where it's literal.** A terminal typing `/arena write the headline...`, the result list with green checks,
  and the prompt card, all clean, simplified mockups.
- **Small, quiet captions.** 1–3 words, white bold on a translucent grey rounded chip, about 40 px. No highlighted
  word. On the seam in split, under the picture in scene.
- **Every switch is on a word.** "100 Claudes" is the grid appearing, "tournament" is the bracket drawing, "becomes
  50" is the board flipping.

## Timeline (seconds, layout, what is shown, what is said)

| Time | Layout | Shown | Speech |
| --- | --- | --- | --- |
| 0.0–1.9 | split | mascot + empty answer card, then it fills in red | "If Claude gives you a bad answer," |
| 1.9–3.4 | scene | stacked red cards, a cursor clicks "Stop" | "Stop" |
| 3.4–5.2 | split | one mascot, then a grid of 100 | "and make 100 Claudes" |
| 5.2–7.5 | scene (dark) | colosseum photo, two mascots face off | "fight to the death for the answer" |
| 7.5–8.7 | split | the gold winning card above mascots | "instead." |
| 8.7–10.8 | scene (dark) | name reveal: big mascot, "ARENA", rays | "Arena" |
| 10.8–12.7 | scene | mascot + gift box, a skill card pops out | "is a free skill" |
| 12.7–14.0 | split | coral "?" bubble | "that turns one question" |
| 14.0–16.2 | scene | bracket draws, mascots along the bottom | "into a tournament." |
| 16.2–18.3 | split | terminal types the command | "Just type /arena with any task" |
| 18.3–22.4 | scene | prompt card, then 100 mascots fill in under it | "and 100 copies of Claude" |
| 22.4–24.4 | scene | four identical prompt cards | "get the exact same job," |
| 24.4–27.3 | split | a fan of colourful approach cards | "each thinking about it in a different way." |
| 27.3–28.7 | scene | mascots line up in pairs | "Then they pair off" |
| 28.7–31.7 | scene (dark) | two answer cards side by side, scores, attack | "and attack each other's answers." |
| 31.7–33.1 | split | judge with a gavel, a scoring table | "A judge will..." |
| 33.1–35.3 | scene | pairs with VS chips, losers knocked out | "...knock out the loser of every match." |
| 35.3–38.9 | split | dark stage, LED board 100 → 50 → 25 | "100 becomes 50, becomes 25 until" |
| 38.9–39.6 | scene (dark) | the board shows 1, one mascot under the spotlight | "only one." |
| 39.6–41.1 | split | mascot holding the gold card | "It doesn't just hand you the winner," |
| 41.1–43.0 | scene | "Attacks survived" card, rows tick green | "it actually shows you every attack" |
| 43.0–44.3 | scene | the bracket, the winner's path lights gold | "that it won on the way there," |
| 44.3–45.0 | split | the gold card with a star and checks | "exactly why it is the best." |

## Rules taken from it

1. Plan the metaphor first: one sentence that the whole video acts out, and the mascot that lives in it.
2. Alternate split and scene; a scene for the idea in motion, a split when the line is personal or a comment on it.
3. Switch on the word that names the next picture, every 1.5–2.5 s; a beat can hold to ~4 s if something keeps
   happening inside it (a count, rows ticking, cards landing).
4. Keep the background world the same in every beat; use a dark stage only for 2–4 big moments.
5. Captions small, grey and quiet; the picture carries the meaning.
