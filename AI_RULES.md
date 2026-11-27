# AI_RULES — how an AI must add a video project

Follow these rules exactly. The studio loads anything that obeys them, with no code changes.

## 1. Folder layout (required)
```
projects/<id>/
  project.json         required
  video.html           required
  voice-script.json    required
  assets/voice/        optional (recorded audio per cue)
```
`<id>` = lowercase kebab-case, e.g. `will-of-d`. Then add an entry to `projects/index.json`:
```json
{ "id": "will-of-d", "title": "THE WILL OF D.", "path": "projects/will-of-d" }
```
Or run `node tools/new-project.mjs <id> "<Title>"` to scaffold everything.

## 2. video.html — the Video Contract
- **One self-contained file.** Inline CSS/JS. No external network requests, CDNs, or remote images/fonts (system font stacks only; data: URIs allowed).
- **Deterministic.** Visuals depend only on time `t`. Never use `Date.now()`, `performance.now()`, `Math.random()` without a seeded PRNG, `requestAnimationFrame` timing for state, or CSS animations that run on their own clock.
- Must define, before `DOMContentLoaded` finishes:
```js
window.MotionVideo = {
  duration: 60,   // seconds
  fps: 24,
  width: 1920, height: 1080,
  setTime(t) { /* draw the exact frame for t seconds */ }
};
```
- Stage is exactly `width x height` and scales via CSS transform to fit the iframe. Use a `<canvas>` or absolutely positioned DOM.
- `setTime` must be safe to call with any `t` in any order (scrubbing backwards must work). Clamp `t` to `[0, duration]`.
- **No audio inside video.html.** Sound and voice are handled by the studio from the voice script.
- No random decorative elements: every animation must support the narration.
- Original artwork only. No copied footage or copyrighted images.

## 3. voice-script.json — the Voice Contract
```json
{
  "voice": { "lang": "en-US", "rate": 0.95, "pitch": 0.9 },
  "cues": [
    { "id": "c1", "start": 1.0, "end": 6.5, "text": "Narration line.", "audio": "assets/voice/c1.mp3" }
  ]
}
```
- One cue per narrated sentence group; `start < end`; cues must not overlap; all within `duration`.
- `text` is spoken words only (no stage directions). Keep ~2.5 words/second so it fits `end - start`.
- `audio` is optional and relative to the project folder.
- The script must **match the video**: the cue should begin when the matching visual appears.

## 3b. Captions
Cue `text` is also shown as captions by the studio. Do not draw captions inside video.html.

## 4. project.json
```json
{
  "id": "will-of-d",
  "title": "THE WILL OF D. | THE SECRET BEHIND ONE PIECE",
  "description": "one line",
  "duration": 78,
  "fps": 24,
  "width": 1920,
  "height": 1080,
  "video": "video.html",
  "voiceScript": "voice-script.json",
  "scenes": [ { "name": "THE MYSTERY", "start": 0, "end": 10 } ]
}
```
`scenes` must be contiguous and end at `duration`. `duration`/`fps`/size must equal those in `video.html`.

## 5. Checklist before committing
1. `node tools/validate.mjs` passes.
2. Scrub the project in the studio from 0 to the end with no errors in the console.
3. Commit each file separately as it is created, then update `PROGRESS.md` if working on the studio itself.

## 6. Never
- Never edit other projects when adding one.
- Never rename the contract fields.
- Never put API keys or secrets in any file.
