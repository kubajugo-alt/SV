# Alan 2.0 — architecture (one Alan, three conversational engines)

> History: phase one (commit `ca426c0`) built a standalone overlay, and this document described only
> that. Since Alan 2.0 the extension is **Alan Bridge**, a supporting component of the original app.
> The phase-one capture design still holds (§7); what changed is marked "revised" or "new".

## 1. Principle

One Alan application (`interface/`), one visual engine (`interface/js/avatar.js`), three engines that
hold the conversation:

| | Original | Local | ChatGPT |
|---|---|---|---|
| Who listens, thinks, speaks | Claude + ElevenLabs (Netlify functions) | `serve.py`: Ollama model, faster-whisper, Chatterbox/Piper | Official ChatGPT Voice in Chrome |
| How the page is opened | the Netlify site | `http://127.0.0.1:8888/` from `serve.py` | either of the above with `?engine=chatgpt` |
| Paid | yes | no, unless `start.sh` finds key files (it then switches mind/voice to Claude/ElevenLabs) | no (ChatGPT subscription) |
| Alan's tools | 33 + web search | ~20 | none (no tool trigger exists; see ROADMAP Phase 3) |

Full per-feature table: CAPABILITY-MATRIX.md.

## 2. Engines in the app (`interface/js/engines/`) — new

- `index.js` declares each engine's **capabilities** (`observed` / `available` / `unavailable`, never
  guessed), chooses the engine and adapts the config:
  - explicit choice: `?engine=chatgpt` or `engine` in `config.local.js`;
  - otherwise the page's own mind: `original` when served by the cloud (`config.cloud`), else `local`.
    Without the parameter nothing changes for the existing app.
- `configFor('chatgpt')` turns the paid paths off in the page: `chat:''` (no model), `stt:''` (no
  microphone of Alan's), `tts:''` (no voice of Alan's), no fillers, no hands-free, and
  `mouthSilently:false` (a reminder is shown as text; the mouth moves only for ChatGPT's voice).
  `initiative.js` stays off by itself, since it needs `config.chat`.
- `startEngine` replaces the former `startMic(startChat())` + `startInitiative()` lines of `main.js`:
  the original and local engines start exactly those; the ChatGPT engine starts `engines/chatgpt.js`.
- Switching engines is a page reload with or without the parameter. There is no runtime fallback, so
  a failure of ChatGPT Mode can never silently start a paid path.

The ChatGPT adapter (`engines/chatgpt.js`) connects to the bridge, shows its state in the panel
("ROZMOWA": *BRAK ALAN BRIDGE* / *KLIKNIJ IKONĘ ALANA NA CHATGPT* / *SŁUCHAM CHATGPT*), feeds the
voice's loudness into the shared receiver, and offers `disconnect()` (key **X**). It reports no
listening, thinking, text or tools: the bridge cannot observe them.

Everything else in the app runs unchanged in ChatGPT Mode: room, face and idle scenes, the home
panel (`/home`), timers and reminders (`/agenda`, shown as text), Home Assistant feed and safety
alerts (`feed:'ha'`), studio mode, help (shows the ChatGPT Mode keys), the cloud windows (U, K, Z, B),
the physical TV helper.

## 3. Shared components (one implementation each)

| Component | Source | Used by |
|---|---|---|
| Animation engine | `interface/js/avatar.js` | app; extension (copied by `scripts/build-chatgpt-overlay.mjs`) |
| Page state | `interface/js/store.js` | app; extension (copied) |
| Voice gate + receiver | `interface/js/voicegate.js` (was `extensions/chatgpt-overlay/levels.js`) | app's ChatGPT adapter; extension overlay and audio-thread meter (copied) |
| Paintings | `interface/art/` | app; extension (copied) |
| Cards (map, picture, QR, link, reminder), panel, music | `interface/js/ui.js`, `music.js` | app only. The full interface comes with configuration B rather than by copying more into the extension |

`voiceReceiver()` applies each level when it is heard (measured time + output latency), drops
levels older than 1 s, cancels pending ones on `reset()`, and notifies the store only when speaking
starts and ends (the deadline is moved on in place in between), so the app does not re-render 60
times a second.

## 4. Alan Bridge (`extensions/chatgpt-overlay/`)

```
 click on the extension icon (user gesture, chatgpt.com tab only)
        │
        ▼
 background.js (service worker)
   tabCapture.getMediaStreamId → offscreen document, session = random UUID
   chrome.storage.session: capture = { tab, session, since }, ended = reason
        │
        ▼
 offscreen.js
   tab stream ─► AudioContext.destination            (playback: ChatGPT stays audible)
             └─► 180 Hz HP ─► 4 kHz LP ─► AudioWorklet meter (audio thread, every ~16 ms)
   BroadcastChannel 'alan-voice': { type:'level', session, level, at, delay }
        │                                     │
        ▼                                     ▼
 overlay.js (iframe over ChatGPT)        background.js relays to connected app ports
   accepts only its own tab's current         │ chrome.runtime port (externally_connectable)
   session (configuration A)                  ▼
                                         Alan app, ?engine=chatgpt (configuration B)
                                           engines/chatgpt.js → voiceReceiver → avatar.js
```

### 4.1 Capture lifecycle — revised

| Event | Behaviour |
|---|---|
| Icon click on a ChatGPT tab | Capture starts with a new session id; badge ON; overlay shown |
| Icon click on the capturing tab | Capture ends (disconnect), overlay hidden |
| Icon click on another ChatGPT tab | The old capture ends ("moved to another tab"); the new tab is captured |
| Overlay **Ukryj** / Alt+Shift+A | Hides Alan only. **Capture keeps running** (audio still routed through the offscreen document) |
| Overlay **Rozłącz**, app key **X**, command "disconnect" (no default key) | Ends the capture: tracks stopped, AudioContext closed, **offscreen document closed** |
| Track ended / `tabCapture.onStatusChanged` stopped or error | Capture state cleared; overlay and app show it |
| Tab closed / navigates off ChatGPT | Capture ends |
| ChatGPT tab reloads | Content script asks; if the capture still runs, the overlay returns; the badge is restored |
| Service worker restarts | On start, and on every hello, connect and click, the stored state is reconciled: kept only if the offscreen document is alive **and** holds the same session, and Chrome does not report that tab's capture as stopped or failed (`tabCapture.getCapturedTabs`) |

Whether Chrome keeps a tab capture through a reload of that tab is not verified (manual test 11).
The reconciliation deliberately never ends a capture merely because `getCapturedTabs` omits a tab
(its behaviour for offscreen-consumed streams is unverified); it acts only on a definite signal.

### 4.2 Session isolation — new

The channel `alan-voice` is extension-wide: every overlay frame in every tab and the service worker
receive every level. Before Alan 2.0 an overlay in a second ChatGPT tab, or one left from an earlier
capture, moved its mouth to any capture. Now:

- every level carries the capture's session id;
- an overlay knows its own tab (`chrome.tabs.getCurrent`) and the current capture (`storage.session`),
  and accepts a level only if the capture is of its tab and the session matches;
- the service worker relays to the app only levels of the current session;
- a session change resets the receiver (pending levels cancelled, mouth closed);
- levels older than 1 s are dropped.

### 4.3 Audio timing — revised

Phase one measured loudness with `setInterval(16)` in the offscreen document. Chrome may throttle
timers in pages nobody looks at, which would delay the mouth after a silence. Loudness is now
computed on the audio thread (`meter-worklet.js`, every 16 ms of samples), where timers play no part;
the main thread only forwards each value. Output latency is still read from the AudioContext and
applied by the receiver.

## 5. Configurations A and B

| | A: overlay in the extension iframe over ChatGPT | B: the Alan app in its own window, fed by the bridge |
|---|---|---|
| What is shown | Alan's room and face only | The whole app: room, panel, timers, alerts, cards, help, keys |
| Shared code | engine, state, gate copied at build time | the app itself, unchanged |
| Reliability | depends on ChatGPT's page tolerating an extension iframe (CSP not verified live) | does not touch ChatGPT's page beyond capture |
| Latency | in-process BroadcastChannel | one extra hop through the service worker port (same machine; not measured live) |
| Installation | load the extension | load the extension + open the app with `?engine=chatgpt` (local `serve.py`, or Netlify after approval) |
| Access to ChatGPT controls | bottom strip left uncovered (adjustable), hide/show | ChatGPT stays a normal tab or window, fully accessible |
| Physical TV | ChatGPT window would have to be on the TV | app window full-screen on the TV (kiosk), ChatGPT on the laptop screen; same Chrome profile |
| Safety alerts, reminders, home panel | none | as in Local (with HA settings) |
| Security | content script on chatgpt.com, no network | plus an external port, only from Alan's origins (§6) |
| Compatibility with the app | separate minimal view | is the app |

**Recommendation:** B is the main configuration: it keeps everything the app already does and suits
the TV. A stays as the lightweight "Alan on the laptop over ChatGPT" view and as the fallback when the
app is not running. Neither requires changing ChatGPT's page.

## 6. Bridge to the app (authenticated, narrow) — new

- The extension has a **fixed id** (`ongfmnfkkfmbgljnjimomcoamjfpmkko`) from the public key in its
  manifest. No private key is kept; none is needed for an unpacked extension.
- `externally_connectable.matches`: `https://alan-sanches-dom.netlify.app/*`, `http://127.0.0.1/*`,
  `http://localhost/*` (any port). Chrome lets only pages on these origins call
  `chrome.runtime.connect(id)`; the service worker checks the origin again, and the port name `alan-app`.
- No localhost or LAN server is added: the browser's extension messaging is the bridge. A
  BroadcastChannel cannot cross from the web origin to the extension origin and is not used for this.
- The app receives `hello` (bridge version, capabilities), `status` (capturing, session, reason) and
  `level` (loudness, time, latency). It can send one request: `disconnect`. It cannot start a capture
  (that needs the user's click), read ChatGPT, or send anything to ChatGPT.
- If the service worker restarts, the port closes; the app shows *BRAK ALAN BRIDGE* and reconnects
  with backoff (1 s doubling to 30 s).
- Residual risk: any page served on localhost by any local program can connect and read the loudness
  of ChatGPT's voice or disconnect the capture. No words or audio are exposed. See SECURITY.md §3.

## 7. Phase-one design still in force

- Capture only from the user's click on the icon, only chatgpt.com / chat.openai.com.
- Tab output only: the user's microphone is not in the stream, so their speech cannot move the mouth.
- iframe isolation; the content script never reads ChatGPT's page and accepts only the frame's own
  messages (`event.source`), for hide, fullscreen and the size of the free strip.
- Lip sync from loudness with the app's `mouthFor(level)`: four shapes; not phoneme-accurate.
- Listening and thinking are not observable and are not shown; idle is the fallback.
- No network requests from the extension.
