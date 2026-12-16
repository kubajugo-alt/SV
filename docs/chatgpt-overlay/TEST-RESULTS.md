# Alan 2.0 — test results

Branch `feature/chatgpt-avatar-overlay`. Newest first; earlier results are kept below.

## Environment, and what it cannot do

- Linux container, Playwright's Chromium in headless mode, no GPU, **no audio output device**.
- **No access to chatgpt.com** (network policy of the test environment) and no ChatGPT account.
- Tab capture needs a click on the extension icon, which automation cannot do.
- No Home Assistant, Samsung TV, Netlify deployment or macOS.

So **ChatGPT Voice itself, real tab capture, audible playback through speakers, real output latency,
Home Assistant and the TV were not tested.** The manual procedure is in INSTALLATION.md §4.

## 2026-12-16 — live Phase 1A validation on Kuba's Mac (in progress)

Kuba ran the steps by hand on macOS with Google Chrome and the Alan Sanches ChatGPT Project (voice
Arbor); the results below are what Kuba reported. This session cannot see or drive the Mac.

| Step | Result |
|---|---|
| `serve.py --engine none` starts (`ALAN on http://127.0.0.1:8888/`) | PASS |
| Extension loads unpacked, id `ongfmnfkkfmbgljnjimomcoamjfpmkko`, no errors | PASS |
| App at `127.0.0.1:8888/?engine=chatgpt`: room renders, "ROZMOWA W CHATGPT · X ROZŁĄCZ", bridge connected ("KLIKNIJ IKONĘ ALANA NA CHATGPT") | PASS (screenshot) |
| Capture starts on the ChatGPT project tab (Chrome's capture indicator on the tab) | PASS |
| **Overlay inside chatgpt.com** receives levels | **FAIL**: it stayed on "Dźwięk podłączony — czekam na głos ChatGPT" and never moved. Cause (most likely): Chrome partitions BroadcastChannel for an extension frame inside a third-party page, so the offscreen document's channel did not reach it. The automated test had opened the overlay as a top-level tab and missed this. **Fixed** (below); not yet re-tested live. |
| App window moves with ChatGPT's voice | PARTIAL: it moves, but **the mouth opened only slightly, with one shape, and sometimes not at all**. Cause: ChatGPT's captured voice is quiet against fixed loudness thresholds, and the shape came from loudness only. **Changed** (below); not yet re-tested live. |
| Launcher, first run (Kuba) | PARTIAL: Alan opened in full screen; **the capture and ChatGPT Voice did not start**. The shortcut (then ⌥⇧V) was not assigned after reloading the extension, so the key reached ChatGPT's text box and typed "◊"; and ChatGPT opened at its start page, not the project (the saved address was not the project's). Fixed: the shortcut is now ⌃⇧V, which types nothing; the launcher asks again until it has a project address. Not yet re-tested. |
| Launcher, after the fixes (⌃⇧V set in `chrome://extensions/shortcuts`, project address pasted once) | **PASS** (Kuba: "wszystko działa"): the project opens, the capture starts, ChatGPT Voice starts without a click in ChatGPT, Alan's window goes full screen. |
| Mouth with ChatGPT's real voice after automatic gain and band shapes | **PASS, judged by eye** (Kuba: "jest ok"): the mouth opens wider and changes shape. Approximate shapes; not measured against phonemes. |
| Maps and pictures (Phase 2, `?show=1`) | NOT YET TESTED LIVE. Automated: phrases cut from the voice reach `/hear` as WAV (stood in), a named place becomes a map card, only Wikipedia and OpenStreetMap are asked, no phrases once no page asks (e2e 33/33); name finding and Wikipedia matching unit tests PASS; the real `/hear` with faster-whisper `tiny` answers and logs no text. Polish recognition quality of ChatGPT's voice: unknown until tried. |
| Audible playback, interruption, microphone mute, fullscreen, Ukryj, Rozłącz/X, reload, second tab, Chrome restart, no `/chat` `/tts` `/stt` in the `serve.py` log | NOT YET TESTED |

### Changes after the first live run (automated checks only so far)

- **Levels reach the overlay through the service worker** (a `chrome.runtime` port, only the levels of
  the capture of the overlay's own tab) instead of a BroadcastChannel. New e2e check with the overlay
  inside the stand-in ChatGPT page's iframe: it moves with the voice (PASS; max level 0.86).
- **Automatic gain** (`Normaliser` in `voicegate.js`): levels are scaled to the recent peak, so a quiet
  voice still reaches the wide shapes; silence below a floor stays closed (unit test PASS).
- **Mouth shapes from the sound, Rhubarb's letters estimated live.** The audio thread also measures four
  bands (250–550 Hz, 600–1100 Hz, 1700–3000 Hz, above 3.5 kHz); `visemeOf` picks a shape: a → D,
  e → C, i/y → B or C, o/u → E/F, s/sz/t → B, f/w → G, closing after a loud sound → A. Unit test on
  synthetic vowels and hiss: PASS. This is an **approximation from the spectrum, not phoneme
  recognition**, and it is not demonstrated on ChatGPT's real voice yet.
- **Launcher and automatic start** (Kuba's request: real full screen, no click in ChatGPT): the bridge
  has a shortcut (⌃⇧V (Control+Shift+V)) the launcher presses; on capture it presses ChatGPT's own voice button, found by
  its label. e2e on a stand-in page: the voice button is pressed once and the dictation button is not
  (PASS). On the real chatgpt.com: **not yet tested**; the label match and whether ChatGPT plays audio
  after a script's click (autoplay rules) are unverified.
- Bridge and app end-to-end: **28/28** (was 25). `npm test` 43/43; voice-gate unit tests 4/4; Python OK.

## 2026-12-16 — Alan 2.0, Phase 1A and first integration step

Run: `node scripts/build-chatgpt-overlay.mjs && node extensions/chatgpt-overlay/test/e2e.cjs`.
A synthetic voice (140 Hz sawtooth, 600 ms on / 600 ms off) goes through `offscreen.js`'s own
`listen()`; the harness writes the capture state the service worker would write. The app part runs
the real app from `serve.py --engine none` (no models) at `http://127.0.0.1:8897/?engine=chatgpt`.

| Check | Result |
|---|---|
| Extension loads with its fixed id `ongfmnfkkfmbgljnjimomcoamjfpmkko` | PASS |
| Overlay shows "not capturing" when no capture runs | PASS |
| Every burst detected as speaking | PASS, 6/6 |
| Mouth opens after the sound starts (upper bound*) | PASS, 106–143 ms |
| Mouth closes after the sound stops (upper bound*) | PASS, 330–369 ms |
| No speaking in the silences | PASS, 0 samples |
| Mouth picture changes while speaking | PASS |
| **An overlay in another tab ignores this capture** | PASS |
| Overlay states that the voice is connected | PASS |
| **Levels from another capture session are ignored** | PASS |
| **Levels older than a second are ignored** | PASS |
| Capture ends → overlay says so, mouth closes | PASS |
| **"Rozłącz" ends the capture in the service worker** (not only hides) | PASS |
| **Stored capture state corrected when no live capture exists** (service-worker reconciliation) | PASS |
| Overlay over a stand-in ChatGPT page, bottom strip free | PASS |
| ChatGPT's controls stay clickable under the overlay | PASS |
| Overlay hides at once (Alt+Shift+A path) | PASS |
| **App in ChatGPT Mode connects to the bridge, shows capture off** | PASS |
| **App shows "SŁUCHAM CHATGPT" during capture** | PASS |
| **Alan in the app speaks with each of 4 bursts and stops between them** | PASS (4 stretches) |
| **X in the app ends the capture** | PASS |
| **App in ChatGPT Mode sends no request to `/chat`, `/tts`, `/stt`** | PASS |
| **App without `?engine=chatgpt` keeps its usual mode** | PASS |
| No request leaves the computer | PASS |
| No script errors (extension pages and app) | PASS |

**25/25.** \* Polling every ~20–50 ms and an extra AudioContext in the harness: upper bounds, not the
latency a person would see.

A defect found and fixed during this run: in the app, the status line and `data-alan` stayed on
"speaking" between bursts because the end of speaking did not notify the store (the mouth itself was
correct, since the engine reads the deadline every frame). `voiceReceiver` now notifies once speaking
has ended; the check was tightened to count speaking stretches.

Other suites:

| Suite | Result |
|---|---|
| `npm test` (Netlify functions + new export test) | 43/43 PASS (was 42; +1 `chatgpt-export.test.mts`) |
| Overlay unit tests (`voicegate.js`) | 2/2 PASS |
| Python (`python3 -m unittest discover -s tests`) | 96 run, OK (8 skipped) |
| `node --check` on all changed JS | OK |
| Backup → ChatGPT export, real backup format (`photograph` → `seal` → `open`, made-up data) | PASS; found and fixed: personal notes (`own.jottings`) were not exported |

Not run here: CI on the push (GitHub Actions runs `npm test` for PRs to `main`).

### Still not tested (manual, INSTALLATION.md §4)

1. Real `tabCapture` on a ChatGPT tab; audible playback; real latency on a Mac.
2. Mouth with ChatGPT's real voice; interruption; microphone mute.
3. Reload, navigation, second tab, browser restart with a real capture; service-worker restart with a real capture.
4. Fullscreen with ChatGPT's real controls; CSP of the real chatgpt.com for the extension iframe.
5. Configuration B on Google Chrome stable on macOS, on the TV, with Home Assistant.
6. Netlify-served ChatGPT Mode (not deployed; needs approval).
7. Resource use over hours.

## 2026-12-16 — phase one (commit `ca426c0`)

13/13 PASS on the same kind of synthetic run: extension loads; "not capturing"; 6/6 bursts;
onset 102–125 ms; release 329–358 ms; 0 false samples; mouth picture changes; capture-end state;
overlay on stand-in page with free bottom strip; controls clickable; hides at once; no outside
request; no script errors. Unit tests 2/2; app suite 42/42. The release had been tightened from
~630 ms (hold 220 → 140 ms, faster fall).
