# Handover to ChatGPT — Alan ChatGPT Voice overlay, phase one

Hello ChatGPT. This is the state of the phase-one prototype on branch
`feature/chatgpt-avatar-overlay`, for your independent review. Nothing has been merged or deployed.

## Decisions made

1. **Chrome Manifest V3 extension** (`extensions/chatgpt-overlay/`), not a page or a bookmarklet:
   it is the only supported way to get a tab's audio (`chrome.tabCapture`, started by the user's
   click on the extension icon) without touching ChatGPT's internals.
2. **Audio in an offscreen document**: tab stream → AudioContext → played back to the destination
   (capture would otherwise mute the tab) and analysed (voice band, RMS) every 16 ms.
3. **Alan in an iframe** of an extension page over chatgpt.com: isolated styles and scripts both ways;
   a bottom strip stays uncovered for ChatGPT's own voice controls.
4. **The app's engine reused unchanged** (`avatar.js`, `store.js`, paintings), copied at build time by
   `scripts/build-chatgpt-overlay.mjs`, not forked.
5. **Only "speaking" is shown as a state**, because it is the only one observable without reading the
   page or its network. Listening and thinking are not faked; idle is the fallback.
6. **Loudness lip sync** with a gate (hysteresis) tuned on measurements; latency compensated by the
   AudioContext's reported output latency.
7. **No new export endpoint** for runtime memories: the app's existing password-protected backup
   window provides a readable JSON; a local script turns it into Markdown in a git-ignored folder.

## Files created or modified

Created:
- `extensions/chatgpt-overlay/manifest.json`, `background.js`, `offscreen.html`, `offscreen.js`,
  `content.js`, `overlay.html`, `overlay.js`, `overlay.css`, `levels.js`
- `extensions/chatgpt-overlay/test/levels.test.mjs`, `test/e2e.cjs`, `test/harness.html`, `test/harness.js`
- `scripts/build-chatgpt-overlay.mjs`, `scripts/export-chatgpt-project.mjs`, `scripts/chatgpt-memory-from-backup.mjs`
- `docs/chatgpt-overlay/ARCHITECTURE.md`, `TEST-RESULTS.md`, `INSTALLATION.md`, `CHARACTER-MIGRATION.md`, `HANDOVER.md`
- `docs/chatgpt-overlay/export/01…04, 06` (generated, public sources only)

Modified:
- `.gitignore`: `extensions/chatgpt-overlay/alan/` (build output), `private/` (private exports)
- `package.json`: `npm test` also runs the overlay's unit tests; `build:overlay` script

Not modified: anything under `interface/`, `netlify/`, `prompts/`, the deployment workflow.

## Confirmed (automated, see TEST-RESULTS.md)

- The extension loads in Chromium; the overlay renders Alan's room and animations unchanged.
- A synthetic voice through the real playback/analysis code opens Alan's mouth for every burst, keeps
  it closed in the silences, closes it ~0.35 s after the sound (upper bound), opens within ~0.1 s.
- Capture-ended state is shown and the mouth closes.
- The overlay sits over a stand-in ChatGPT page; controls in the bottom strip remain clickable; it
  hides at once.
- No network request is made by the extension; no API is called.
- The app's own tests still pass (42/42).

## Unverified assumptions

- That `tabCapture` + playback through the offscreen document works on chatgpt.com in Chrome stable
  and keeps ChatGPT Voice audible without artefacts. (Standard documented pattern; not run here.)
- That ChatGPT Voice's audio is played inside the tab (Web Audio or media element), so tab capture
  receives it. If ChatGPT ever routed audio elsewhere, the overlay would see silence.
- That ChatGPT's voice controls are at the bottom of the page and fit in the uncovered strip (default
  140 px, adjustable).
- That Chrome allows an extension iframe on chatgpt.com despite the page's CSP (it normally does for
  web-accessible extension resources).
- Behaviour across reloads, navigation and service-worker restarts.

## Known limitations

- Lip sync is loudness-based: four mouth shapes, not phoneme-accurate.
- No listening or thinking expression (not observable).
- ChatGPT's own controls are not driven by the overlay, only left accessible.
- Desktop Chrome only; the phone uses ChatGPT's own app without Alan's picture.
- Alan's ElevenLabs voice is not reproduced; ChatGPT speaks with its own voice.
- Alan's in-app mechanisms (his own day, mood, journal, sense of time, tools) do not exist in the
  ChatGPT Project.

## Security and privacy

- Permissions: `tabCapture`, `offscreen`, `activeTab`, `scripting`, `storage`; no host permissions,
  no cookies/webRequest/tabs.
- The content script does not read ChatGPT's DOM, requests, cookies or storage; it only adds and
  hides its own iframe and accepts three actions from that iframe (checked by `event.source`).
- Audio is processed in memory and discarded; nothing is recorded or sent.
- No credentials, session tokens or private data in the repository; private memory exports go to a
  git-ignored folder on the user's own computer, created only from a backup the user downloads.
- The public export contains only text already public in this repository.

## Questions for independent review

1. Is the gate (open 0.06 / close 0.03, attack 30 ms, hold 140 ms) a good default for ChatGPT's
   voices, or should it adapt to the measured noise floor?
2. Is playback through the offscreen AudioContext the right way to keep the tab audible, or would
   another supported approach reduce latency or risk of artefacts?
3. Should "listening" be shown from a local microphone voice-activity detector (extra permission,
   never recorded), labelled as inferred — or is idle the more honest choice?
4. How should the Project's instructions reconcile Alan's canon ("sees himself as a person") with
   transparency about being an AI when sincerely asked? (CHARACTER-MIGRATION.md §4)
5. Is the category split of the prompt sections right (especially PODRÓŻE and GŁOS in category 6)?

## Recommended next steps

1. Kuba runs the manual test (INSTALLATION.md §4) and records the results in TEST-RESULTS.md.
2. Tune the gate and latency on the real voice; consider noise-floor adaptation.
3. Decide on "listening" (local mic VAD) after step 1.
4. Explore local viseme estimation from the spectrum for the round/wide shapes (E, F).
5. Kuba exports the private memories (CHARACTER-MIGRATION.md §3) and builds the ChatGPT Project with
   your adaptation of categories 1–5.
6. Only then consider packaging the extension (still unpacked, private use).
