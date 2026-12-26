# Changelog

## 0.7.0 (unreleased): transcripts, full screen and the new look

Fixes and improvements to the local app. FrameJam Cloud isn't in this release; it comes later. You need this npm release
for the app changes; the playbook changes reach installs through the catalog.

### Transcripts

- A video with only music or silence no longer gets made-up words: FrameJam downloads whisper.cpp's small voice
  detection model (885 KB) with the speech model and only transcribes where someone speaks, which also makes word
  timings more exact. If you already have a speech model, the Transcript tab asks once before downloading it.
- Transcripts read as short paragraphs of two or three sentences, each with its start time to click.

### Full screen

- Switch versions from the full-screen video controls. Menus and keyboard shortcuts stay visible in full screen.
- `T` switches between the comments and the transcript.
- The sidebar's tabs and buttons stay clear of the macOS menu bar.

### Look

- The local app matches framejam.ai: dark pages, the same type, buttons and cards.
- On a phone, the button row under the player stays inside the frame and wraps onto two lines when it's narrow,
  instead of cutting off the last buttons.

### Playbooks (through the catalog)

- New: **Trailer Launch**.
- Playbooks work in sandboxes with limited network: templates ship GSAP and their fonts instead of loading them from
  a CDN, and no file sits more than two folders below a playbook's root.

### What leaves your computer

Local transcription also downloads a voice detection model (885 KB) from Hugging Face, once, when you press
**Transcribe**. `README.md` and `plugin/README.md` list this.
