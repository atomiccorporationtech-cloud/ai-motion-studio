# AI Motion Studio — Master Plan

A zero-build, static web studio for **editing HTML motion-graphics videos**, adding **voice-over**, and **loading saved projects straight from the `projects/` folder** on any static host (GitHub Pages, Netlify, `npx serve`).

## Goals
1. Open any project from `projects/<name>/` directly in the hosted studio.
2. Drop/paste a raw `.html` motion file into the editor, edit it live, preview it.
3. Voice-over: AI-written `voice-script.json` cues + browser TTS preview + recorded/uploaded audio files per cue.
4. AI-friendly: an AI that adds a folder under `projects/` (following `AI_RULES.md`) produces both the HTML video **and** its voice script, and the studio picks it up automatically.
5. Export: download project as a folder-shaped bundle, and a frame-render script (Puppeteer + FFmpeg) for MP4.

## Architecture
```
index.html                  Studio shell (no build step)
studio/css/studio.css       Dark cinematic UI
studio/js/
  app.js                    Boot, state, wiring
  project-loader.js         Reads projects/index.json + project.json, local files, drag-drop
  player.js                 iframe player, deterministic time control, scrubber, 24fps clock
  editor.js                 Code editor (textarea + line numbers), live reload, save
  voice.js                  Cue list, TTS preview, audio file playback, recording
  timeline.js               Timeline UI: scenes + voice cues, drag to retime
  export.js                 Download bundle, copy AI prompt, project.json writer
projects/index.json         Manifest of all projects (the studio lists this)
projects/<id>/
  project.json              Metadata: title, duration, fps, resolution, scenes
  video.html                The motion graphics (follows the Video Contract)
  voice-script.json         Narration cues (start/end/text/audio)
  assets/voice/*.mp3|wav    Optional recorded voice files
templates/                  Starter project for new videos
schema/                     JSON schemas for validation
tools/
  new-project.mjs           Scaffold a project + update manifest
  validate.mjs              Validate all projects against AI_RULES
  render-frames.mjs         Puppeteer frame export (24fps) + FFmpeg command
.github/workflows/pages.yml Deploy to GitHub Pages
AI_RULES.md                 Rules any AI must follow when adding a project
PROGRESS.md                 Live checklist + percent complete (resume point)
```

## The Video Contract (core idea)
Every `video.html` is deterministic and time-driven. It must define:
```js
window.MotionVideo = {
  duration: 78,          // seconds
  fps: 24,
  width: 1920, height: 1080,
  setTime(t) { /* render the exact frame for time t (seconds) */ }
};
```
The studio never relies on wall-clock playback inside the video; it calls `setTime(t)` every frame. This makes scrubbing, voice sync, and frame-accurate export trivial.

## Voice Script Contract
```json
{ "voice": {"lang":"en-US","rate":0.95,"pitch":0.9},
  "cues":[{"id":"c1","start":1.0,"end":6.5,"text":"...","audio":"assets/voice/c1.mp3"}] }
```
`audio` is optional; if absent the studio uses browser TTS.

## Build Phases (see PROGRESS.md for status)
- **Phase 0** Plan, rules, progress tracker
- **Phase 1** Contracts, schemas, templates
- **Phase 2** Studio shell + styles
- **Phase 3** Loader + player
- **Phase 4** Editor
- **Phase 5** Voice
- **Phase 6** Timeline
- **Phase 7** Export + tools
- **Phase 8** Example project (The Will of D.) + deploy + README

## Working rule
Every file is committed to `main` immediately after it is created. After each commit, `PROGRESS.md` is updated. To resume after a limit reset: read `PROGRESS.md`, continue at the first unchecked item.
