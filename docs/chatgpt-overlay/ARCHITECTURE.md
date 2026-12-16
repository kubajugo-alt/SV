# ChatGPT Voice overlay — architecture (phase one)

Alan Sanches as the visual interface for the official ChatGPT Voice conversation in Chrome. ChatGPT
keeps the conversation, the microphone, the voice and the history; the extension only watches the
sound ChatGPT plays in its own tab and moves Alan to it. No API of any kind is called.

## 1. What was verified in the repository

| Component | Finding | Used by the overlay |
|---|---|---|
| `interface/js/avatar.js` | The whole animated scene: rooms by time of day (day, dusk, night), the figure, faces, mouth patches, blinks, glances, idle scenes (reading, coffee, smoking, stretching, writing), smoke, lamps, clock, rain, TV. Depends only on `store.js`; loads paintings relative to itself (`../art/`). Mouth follows `signal.mouth` (phonetic cues) or, without them, `signal.level` (loudness → closed / small / mid / open shapes). | **Yes, unchanged** |
| `interface/js/store.js` | Page state (`mode()`: alert > speaking > thinking > feed state) and `signal` (level, mouth). | **Yes, unchanged** |
| `interface/art/` | Room paintings (3) and Alan's sprites (25). | **Yes, unchanged** |
| `interface/js/speech.js` | The app's own voice pipeline: fetches ElevenLabs audio from `/tts`, plays it, measures it, applies mouth cues. | No (it is the competing pipeline the brief excludes) |
| `interface/js/mic.js`, `chat.js`, `fillers.js` | The app's own microphone, conversation and "thinking" lines, all through the Netlify backend. | No |
| `interface/js/eyes.js` | Optional webcam face recognition. | No |
| `netlify/functions/chat.mts`, `tts.mts`, `stt.mts`, `netlify/lib/mind.mts`, `env.mts` | Claude (Anthropic) mind and ElevenLabs voice and hearing, with the household's memory in Netlify Blobs. | No (overlay is self-contained) |
| `prompts/*` | Character, memories, travel guide (public); household file is an example only. | Exported for ChatGPT (see CHARACTER-MIGRATION.md) |

The engine is shared, not forked: `scripts/build-chatgpt-overlay.mjs` copies `avatar.js`, `store.js`
and `interface/art/` into `extensions/chatgpt-overlay/alan/` (git-ignored). A change to Alan in the
app reaches the overlay at the next build.

## 2. Components

```
 click on the extension icon (user gesture, chatgpt.com tab only)
        │
        ▼
 background.js (MV3 service worker)
   chrome.tabCapture.getMediaStreamId({ targetTabId })
   creates the offscreen document, shows the overlay in the tab
        │ streamId
        ▼
 offscreen.html / offscreen.js  (extension page, no UI)
   getUserMedia({ chromeMediaSource: 'tab' })        ← the tab's own audio output only
   AudioContext:  source ──► destination               (playback: ChatGPT stays audible)
                  source ──► 180 Hz HP ──► 4 kHz LP ──► AnalyserNode
   every 16 ms: RMS level + the context's output latency
        │ BroadcastChannel('alan-voice')  (same extension origin, in-browser only)
        ▼
 overlay.html / overlay.js  (extension page in an <iframe> over chatgpt.com)
   applies each level after the output latency (mouth follows the ear)
   Gate (levels.js): smoothing + hysteresis → signal.level, store.speakingUntil
   avatar.js (the app's engine) draws Alan in his room
        ▲
 content.js on chatgpt.com: creates/hides the iframe, leaves a bottom strip uncovered,
 handles fullscreen; never reads ChatGPT's page
```

**Why these pieces**

- **tabCapture from the action click.** The only supported way to get a tab's audio in an extension;
  Chrome requires the user's click on the extension, so capture is always explicit. Only the ChatGPT
  tab is captured; other tabs get a "?" badge.
- **Offscreen document.** A Manifest V3 service worker has no Web Audio or `getUserMedia`. The
  offscreen document (reason `USER_MEDIA`) holds the stream and the AudioContext.
- **Playback preserved.** Capturing a tab mutes it; the captured stream is connected straight back to
  the AudioContext's destination, so ChatGPT is heard as before.
- **Tab output only.** Tab capture contains what the page plays, not the microphone. The user's voice
  and room noise therefore cannot open Alan's mouth (ChatGPT does not play the user's voice back).
- **iframe overlay.** An extension page in an iframe is isolated from ChatGPT both ways: ChatGPT's
  CSS cannot restyle Alan, and Alan's scripts cannot see or change ChatGPT's page.
- **BroadcastChannel.** Offscreen document and overlay are pages of the same extension origin; the
  channel carries ~60 small messages a second without going through the service worker.

## 3. States: observed and not observed

| State | How it is known | Shown as |
|---|---|---|
| ChatGPT is speaking | **Observed**: loudness of the tab's audio output | Speaking: mouth moves with the sound, head nods with the voice |
| ChatGPT stopped (end of reply, or interrupted by the user) | **Observed**: the sound stops | Mouth closes within ~0.35 s (measured, §5) |
| Capture running / ended | **Observed**: stream status, track `ended` event | Status text in the overlay; badge "ON" on the icon |
| User is speaking / ChatGPT is listening | **Not observable** without reading ChatGPT's page or its network, which the brief rules out | Not shown: idle |
| ChatGPT is thinking | **Not observable** (same reason) | Not shown: idle |
| Voice session started or ended, microphone muted | **Not observable** | Not shown; ChatGPT's own controls stay visible under the overlay |

The conservative fallback is plain idle (blinking, glances, a passing smirk, and after 40 s of quiet
the ambient scenes). No "listening" or "thinking" face is faked.
A later, still local option for "listening": analyse the microphone in the offscreen document (voice
activity only, never recorded or sent). It needs its own microphone permission for the extension and
then "thinking" could be inferred as "user stopped, ChatGPT not yet speaking" — inferred, and it would
be labelled so. Not built in phase one.

## 4. Lip synchronisation

- Loudness (RMS of the voice band, scaled exactly like `speech.js`) → the engine's existing
  `mouthFor(level)`: closed calm (N), small (B), mid (C), open (D). Mouth shapes hold at least 85 ms
  and blend (the engine's own anti-flicker).
- `Gate` (`levels.js`): fast rise, faster-than-app fall, opens after 30 ms above 0.06, closes after
  140 ms below 0.03; the mouth gets no level while closed. Short clicks and low hum do not open it.
- Latency compensation: each level carries the AudioContext's `outputLatency + baseLatency`; the
  overlay applies it that much later.
- **Not phoneme-accurate.** ChatGPT Voice gives no timing of sounds. Shapes E, F, G, H (wide, round,
  f/v, l/th) are not used. Phase two could estimate a few visemes locally from the spectrum (e.g.
  spectral centroid and low-band energy for "round" vs "wide"); this has not been tried.

## 5. Controls

- **Extension icon**: start (capture + overlay) / stop (capture off, overlay hidden). Badge "ON".
- **Alt+Shift+A**: show or hide Alan instantly; capture keeps running.
- Overlay toolbar (top right, faint until hovered): *Pokaż ChatGPT* (hide), *Pełny ekran* (whole
  page fullscreen; ChatGPT's controls stay in the bottom strip), ▼ ▲ (size of the uncovered strip,
  remembered).
- **ChatGPT's own voice controls** (start voice, mute, end) are not automated or imitated: ChatGPT's
  DOM is not a stable interface. They stay directly usable in the uncovered strip at the bottom.
  Starting voice mode is done in ChatGPT as usual, before or after starting Alan.

## 6. Recovery

| Event | Behaviour | Status |
|---|---|---|
| Capture ends (track `ended`, e.g. tab audio stops being shared) | offscreen reports it, background clears its state and badge, overlay shows "not capturing" and closes the mouth | Tested with a synthetic stream |
| Tab closed | background stops capture | Code path only, not tested |
| Tab navigates away from ChatGPT | background stops capture | Code path only, not tested |
| ChatGPT tab reloads | the new content script asks the background; the overlay reappears if capture is still active. Whether Chrome keeps the capture through a reload was **not verified** | Untested |
| Service worker restarts | capture state is kept in `chrome.storage.session` | Untested |
| Extension disabled or removed | Chrome ends the capture; ChatGPT plays normally again | Untested |

## 7. Security and privacy

- Permissions: `tabCapture` (the click-started capture), `offscreen` (audio processing), `activeTab`
  and `scripting` (add the content script to a ChatGPT tab opened before installation), `storage`
  (overlay strip size and capture state). No `host_permissions`, no `tabs`, no `cookies`, no
  `webRequest`, no `<all_urls>`.
- The content script runs only on `chatgpt.com` and `chat.openai.com`, does not read the page, its
  requests, cookies or storage, and accepts messages only from its own iframe, for three actions.
- Audio is analysed in memory, frame by frame; nothing is recorded, stored or sent.
- The extension makes no network requests (checked by `test/e2e.cjs`).

## 8. Effect on the existing app

Only new files, plus: `.gitignore` (the copied engine and a `private/` folder), `package.json`
(`npm test` also runs the overlay's unit tests; a `build:overlay` script). The app, its functions and
its deployment are untouched; production deploys only from `main`.
