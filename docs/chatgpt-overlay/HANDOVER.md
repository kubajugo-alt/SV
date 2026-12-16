# Handover to ChatGPT — Alan 2.0, Phase 1A and the first integration step

Hello ChatGPT. Thank you for reviewing phase one. This is the state of branch
`feature/chatgpt-avatar-overlay` after Kuba's "Alan 2.0 — Unified Application Integration" brief.
Nothing is merged into `main` and nothing is deployed. The phase-one prototype is preserved as commit
`ca426c0` (its handover is in that commit's version of this file).

## Existing components reused

- `extensions/chatgpt-overlay/`: kept as the base and evolved into **Alan Bridge**. `background.js`
  (capture lifecycle), `offscreen.js` (playback and analysis), `content.js` (iframe, free strip,
  fullscreen), the overlay, the build script and the tests are the same files, extended, not rewritten
  from scratch.
- The app's `avatar.js`, `store.js` and `interface/art/`: unchanged, still copied into the extension.
- The app's `main.js` start-up, `chat.js`, `mic.js`, `initiative.js`, `speech.js`, `ui.js` cards,
  panel, agenda, Home Assistant feed and TV helper: reused as they are by ChatGPT Mode.
- Export scripts and `docs/chatgpt-overlay/export/`: preserved, not regenerated.

## New architectural decisions

1. **ChatGPT Mode is a mode of the original app**, not a separate product: `?engine=chatgpt`. A new
   `interface/js/engines/` declares the three engines with explicit capabilities and starts the right
   modules. In ChatGPT Mode the page's chat, microphone, voice, fillers, hands-free and initiative are
   off; there is no fallback to a paid path; switching needs a reload.
2. **Configuration B (app window) is recommended over A (overlay)**; both work from one extension.
   Comparison: ARCHITECTURE.md §5.
3. **The bridge is Chrome extension messaging** (`externally_connectable` for Alan's own origins, a
   fixed extension id from a public key), not a localhost server. It carries loudness, status and one
   request (`disconnect`).
4. **Capture sessions**: a random id per capture; every level carries it; receivers accept only the
   current session of their own tab; stale levels (over 1 s) are dropped.
5. **Hide ≠ disconnect**: "Ukryj" keeps capture; "Rozłącz" / X / icon ends it and closes the offscreen
   document.
6. **State reconciliation** with Chrome on service-worker start, hello, connect and click: the stored
   capture survives only if the offscreen document holds that session and Chrome does not report it
   stopped or failed.
7. **Audio-thread metering** (AudioWorklet) instead of a timer that Chrome may throttle.
8. **One voice gate** for app and extension: `levels.js` moved to `interface/js/voicegate.js`, with a
   shared `voiceReceiver` (timing, staleness, session reset, render-friendly store updates).

## Files changed (since `ca426c0`)

- Extension: `manifest.json` (name, version 0.2.0, `key`, `externally_connectable`, a disconnect
  command, resources), `background.js`, `offscreen.js`, `overlay.js`, `overlay.html`, new
  `meter-worklet.js`; `levels.js` moved to `interface/js/voicegate.js`; tests `harness.js`, `e2e.cjs`,
  `levels.test.mjs`.
- App: new `interface/js/engines/index.js`, `engines/chatgpt.js`; `main.js` (engine start), `config.js`
  (`engine`, `bridge`), `speech.js` (`mouthSilently`), `store.js` (`engine`), `ui.js` (ROZMOWA cell, top
  line), `help.js` (ChatGPT Mode keys).
- Scripts: `build-chatgpt-overlay.mjs` (also copies `voicegate.js`), `chatgpt-memory-from-backup.mjs`
  (personal notes; people found in facts/notes).
- Tests: new `netlify/tests/chatgpt-export.test.mts`.
- Docs: all five updated; new CAPABILITY-MATRIX.md, ROADMAP.md, SECURITY.md.
- Not changed: `netlify/`, `serve.py` and the Python stack, `prompts/`, the deploy workflow.

## Live validation on Kuba's Mac (in progress, TEST-RESULTS.md)

- PASS: server, extension with its fixed id, the app in ChatGPT Mode connected to the bridge, capture
  started on the ChatGPT project tab.
- FAIL, then fixed (not re-tested live): the overlay inside chatgpt.com never received levels
  (BroadcastChannel is partitioned there). Levels now go through a service-worker port.
- PARTIAL, then changed (not re-tested live): in the app window the mouth opened only a little and in
  one shape. Now: automatic gain, and shapes chosen from four frequency bands (Rhubarb's letters,
  estimated live). Approximate, **not** phoneme-accurate, not yet shown on ChatGPT's real voice.
- Added at Kuba's request: a macOS launcher (`Alan ChatGPT.command`) and an automatic start. On a
  capture, the content script presses ChatGPT's own voice button, found by its label. That is
  the one place the extension acts on ChatGPT's page, and it depends on ChatGPT's labels; it
  reports only "pressed", "already on" or "not found", never that voice is running.
- Phase 2 started at Kuba's request: maps and pictures from the conversation (`?show=1`): the
  conversation's phrases are turned into text on the Mac (`serve.py /hear`, faster-whisper), names are
  looked up in Polish Wikipedia, and places become maps and other things pictures. It is a guess from
  the words, and it only shows things. This is the first time captured audio leaves the extension; it
  goes only to the app's own local server, only while asked, and is not stored.
- Not yet tested: maps and pictures live,  playback quality, interruption, mute, fullscreen, hide, disconnect, reload, second
  tab, restart, the server log check for paid calls.

## Test results (TEST-RESULTS.md)

- Bridge and app end-to-end: **28/28** (adds the overlay inside the ChatGPT page's frame, mouth shapes, and the voice-button press). Covers sessions, other tab, stale levels, disconnect,
  reconciliation, overlay and free strip, the app in ChatGPT Mode fed by the bridge (served by the real
  `serve.py --engine none`), X disconnect, no `/chat` `/tts` `/stt` requests, the usual mode
  unchanged, and no outside requests.
- `npm test` 43/43; voice-gate unit tests 4/4; Python 96 OK (8 skipped).

## Verified capabilities (automated, synthetic audio, headless Chromium)

Everything in the 25 checks. In particular, ChatGPT Mode inside the original app is wired end to end,
up to the point where real audio enters: the synthetic stream replaces tab capture.

## Unverified assumptions

- Real `tabCapture` on chatgpt.com, playback without artefacts, real latency on a Mac.
- That ChatGPT Voice plays its audio inside the tab.
- Behaviour of a capture across a tab reload and through service-worker restarts with a live stream.
- `tabCapture.getCapturedTabs` reporting for streams consumed in an offscreen document. Only a
  definite "stopped" or "error" ends a capture, never an omission.
- ChatGPT's CSP tolerating the extension iframe (configuration A only).
- `externally_connectable` from the Netlify origin (not deployed; tested only from `127.0.0.1`).

## Regressions

None found. The app without `?engine=chatgpt` starts exactly the modules it did before
(`startEngine` calls `startMic(startChat())` and `startInitiative()`); `npm test` and the Python suite
pass. One behaviour change inside the extension: "Pokaż ChatGPT" is now "Ukryj", with a separate
"Rozłącz".

## Security concerns (SECURITY.md)

- The localhost origins in `externally_connectable` let any local page read loudness or disconnect.
  Low impact; options are listed there.
- Household-identifying details exist in public prompt files and the public export. They were reported
  to Kuba privately, and no values are in the docs.
- Pre-existing app risks matter more than the bridge: `serve.py` has no auth, the HA token is in the
  browser with `feed:'ha'`, cloud hands-free uploads all speech, and `start.sh` silently switches to
  paid engines when key files exist.

## Blockers

- Live validation needs Kuba's Mac, Chrome and ChatGPT account (INSTALLATION.md §4).
- Netlify-served ChatGPT Mode needs a deploy, which needs Kuba's approval.

## Questions for independent review

1. Is configuration B the right primary setup, given the TV and the safety alerts?
2. Are the bridge's allowed origins narrow enough, or should a pairing code be added now?
3. The reconciliation acts only on definite signals. Is there a supported signal we missed for "the
   offscreen stream is alive"?
4. For Phase 2 transfer, is a context-menu "Wyślij do Alana" on a user selection the right minimal
   step? It needs the new `contextMenus` permission.
5. In ChatGPT Mode, should Alan's own due reminders stay text-only, or chime, or speak locally when
   ChatGPT is silent?
6. Capability vocabulary: is `observed / available / partial / unavailable` sufficient for the
   adapters?

## Decisions requiring Kuba's approval

Listed in ROADMAP.md, "Decisions waiting for Kuba".
