# ChatGPT Voice overlay — test results (phase one)

Date: 2026-12-16. Branch `feature/chatgpt-avatar-overlay`.

## Environment, and what it could not do

- Linux container, Playwright's Chromium in headless mode, no GPU, **no audio output device**.
- **No access to chatgpt.com** (network policy of the test environment) and no ChatGPT account.
- Tab capture (`chrome.tabCapture`) needs a click on the extension icon, which automation cannot do.

So **ChatGPT Voice itself, real tab capture, audible playback through speakers and real output
latency were not tested.** Everything below "Automated" was tested; everything in "Not tested"
needs the manual procedure in INSTALLATION.md.

## Automated

Run: `node scripts/build-chatgpt-overlay.mjs && node extensions/chatgpt-overlay/test/e2e.cjs`
(a synthetic "voice" — a 140 Hz sawtooth, 6 bursts of 600 ms with 600 ms pauses — goes through
`offscreen.js`'s own `listen()`, i.e. the same playback and analysis code tab capture feeds).

| Check | Result |
|---|---|
| Extension loads (MV3 service worker running) | PASS |
| Overlay says "not capturing" when no audio comes | PASS |
| Every burst detected as speaking | PASS, 6/6 |
| Mouth opens after the sound starts | PASS, 102–125 ms* |
| Mouth closes after the sound stops | PASS, 329–358 ms* |
| No speaking in the silences between bursts | PASS, 0 samples |
| Alan's mouth picture changes while he speaks | PASS (screenshot comparison; open mouth with teeth visible at a fixed loud level) |
| Capture ends → overlay says so, mouth closes | PASS |
| Overlay appears over a stand-in ChatGPT page, bottom strip left free | PASS (served locally; the real site was not contacted) |
| Controls in the bottom strip stay clickable (`elementFromPoint` hits them) | PASS |
| Overlay hides at once (same message as Alt+Shift+A) | PASS |
| No request leaves the browser | PASS (only `chrome-extension:` and the locally served stand-in page) |
| No script errors | PASS |

\* Measured by polling the overlay every ~20 ms plus the time of each poll (~20–50 ms), and the
synthetic stream passes through a second AudioContext that real tab capture does not: these are
upper bounds for the pipeline, not the latency a person would see. An earlier setting closed the mouth
only after ~630 ms; it was tightened (hold 220 → 140 ms, faster fall) to ~350 ms.

Unit tests (`node --test extensions/chatgpt-overlay/test/*.test.mjs`, also part of `npm test`):
loudness scaling matches the app's; the gate ignores hum and a single loud frame, opens on voice,
stays open across a 120 ms syllable gap, closes after a real pause. PASS (2/2).

The app's own suite (`npm test`): 42/42 pass, unchanged.

Static check: no `fetch`, `XMLHttpRequest`, `WebSocket`, `sendBeacon` or API address in the
extension's code; the only URLs are the manifest's match patterns for chatgpt.com.

Export scripts: `scripts/export-chatgpt-project.mjs` produced the five public files and fails if a
prompt section is left unsorted; `scripts/chatgpt-memory-from-backup.mjs` was run on a made-up
backup (no real data) and wrote the private files outside the repository; `private/` is git-ignored.

## Not tested (manual, see INSTALLATION.md §4)

1. Real `tabCapture` on a ChatGPT tab after clicking the icon.
2. ChatGPT Voice audio staying audible while captured (playback through the offscreen document).
3. Mouth movement on ChatGPT's real voice; perceived latency with real speakers or headphones.
4. Interrupting ChatGPT by speaking: the mouth should close when ChatGPT stops.
5. Behaviour after reloading the ChatGPT tab, closing it, navigating away, restarting Chrome.
6. Fullscreen with ChatGPT's real controls; their position relative to the bottom strip.
7. Google Chrome stable (tested: Playwright's Chromium only); macOS.
8. Performance on a real laptop (the engine itself ran at 60 fps here in earlier app tests).
