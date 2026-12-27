# Changelog

## 0.7.0 (unreleased): transcripts, comments, full screen and the new look

Fixes and improvements to the local app. FrameJam Cloud isn't in this release; it comes later. You need this npm release
for the app changes; the playbook changes reach installs through the catalog.

### Transcripts

- A video with only music or silence no longer gets made-up words: FrameJam downloads whisper.cpp's small voice
  detection model (885 KB) with the speech model and only transcribes where someone speaks, which also makes word
  timings more exact. If you already have a speech model, the Transcript tab asks once before downloading it.
- Transcripts read as short paragraphs of two or three sentences, grouped into sections at longer pauses. Each
  section and paragraph has its start time to click.

### Comments and playback

- Paste or drop images into a comment (up to 6, 10 MB each). The agent gets them with the comment, and you can
  remove them while editing a draft.
- From v2 on, the comments you made on the version before show as outlined markers on the timeline and as a list
  under this version's comments, with the agent's reply. Click one to jump there and see its pin; `[` and `]` jump
  to the previous or next comment. Turn them off or on from the version menu; the choice is remembered.
- Playback speeds from 0.25× to 4×, picked from a menu. `<` and `>` step the speed, `S` switches between normal
  speed and yours, and the speed is remembered.

### Full screen

- Menus, messages and keyboard shortcuts stay visible in full screen.
- Editing a comment puts the cursor after its text instead of before it.
- `T` switches between the comments and the transcript.
- Where the page can't go full screen (the Claude app), full screen fills the app's browser instead. `F` or `Esc`
  leaves.
- Full screen keeps the project's title, the shortcuts button and the same version menu at the top of the comments,
  as outside it, and keeps them clear of the strip at the top of the ChatGPT app that takes clicks.

### Look

- The local app matches framejam.ai: dark pages, the same type, buttons and cards.
- On a phone, the button row under the player stays inside the frame and wraps onto two lines when it's narrow,
  instead of cutting off the last buttons.

### Playbooks (through the catalog)

- Playbooks work in sandboxes with limited network: templates ship GSAP and their fonts instead of loading them from
  a CDN, and no file sits more than two folders below a playbook's root.

### What leaves your computer

Local transcription also downloads a voice detection model (885 KB) from Hugging Face, once, when you press
**Transcribe**. `README.md` and `plugin/README.md` list this.
