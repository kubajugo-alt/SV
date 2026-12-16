# Alan 2.0 — security and privacy review

Scope: the Alan Bridge extension, ChatGPT Mode in the app, the export scripts, and the existing app
where ChatGPT Mode depends on it. Date: 2026-12-16. Reviewed from code; nothing here was tested
against the live ChatGPT site, Netlify or a real Home Assistant.

## 1. Extension permissions

| Permission | Why | Narrower option |
|---|---|---|
| `tabCapture` | the user-started capture of the ChatGPT tab; `getCapturedTabs` / `onStatusChanged` for state checks | none |
| `offscreen` | Web Audio and `getUserMedia` are not available to a service worker | none |
| `activeTab` | inject the content script into a ChatGPT tab opened before installation, after the click | none |
| `scripting` | the injection itself | none |
| `storage` | `session`: capture state (cleared when Chrome closes); `local`: size of the free strip | none |

No `host_permissions`, no `tabs`, `cookies`, `webRequest`, `<all_urls>`. Content script and
web-accessible resources only on `https://chatgpt.com/*` and `https://chat.openai.com/*`.
`externally_connectable` (new): Alan's own origins only (§3). Alan 2.0 added no permission.

## 2. Message validation

| Message | Accepted only if |
|---|---|
| `alan:hello` (content script) | sender is this extension, has a tab, and its URL is ChatGPT |
| `alan:disconnect` | sender URL is the extension's `overlay.html` in a tab; only that tab's capture is ended |
| `alan:ended` | sender URL is the extension's `offscreen.html`, and its session is the current one |
| Offscreen `start` / `stop` / `state` | `target:'offscreen'` and sender is this extension |
| Overlay → page (`postMessage`) | sent only to a ChatGPT origin (`location.ancestorOrigins`); the content script accepts only `event.source === its frame` and three actions |
| Level on BroadcastChannel (offscreen → service worker) | session id equals the current capture; relayed only to the app ports and to overlay ports in the captured tab |
| Overlay port `alan-overlay` | sender is this extension's `overlay.html` in a tab; it gets only its own tab's capture levels, not older than 1 s |
| App port `hear` (maps and pictures) | only from an app port (above); while any app port asks, the offscreen document cuts the voice into phrases and the worker sends them (16 kHz WAV, base64) to those ports only; none are cut otherwise. The app sends them to its own server (`/hear`), which neither logs nor keeps audio or text. Names go to `pl.wikipedia.org`; maps load OpenStreetMap tiles. Off unless `?show=1` |
| `alan:voice` (service worker → content script) | sent only from `chrome.tabs.sendMessage` right after a capture the user started (icon or ⌃⇧V (Control+Shift+V)); the content script presses ChatGPT's own voice button and nothing else, and reads no conversation text. Off with `autoVoice: false` |
| App port | origin listed in the manifest **and** in `APP_HOSTS`, port name `alan-app`; only `disconnect` is acted upon |

## 3. Bridge to the app

- **Exposed:** the loudness of ChatGPT's voice (~60 numbers a second), capture on/off, a reason text.
  **Not exposed:** words, audio, page content, cookies, account data.
- **Accepted:** `disconnect` only. A connected page cannot start capture or control ChatGPT.
- **Who can connect:** pages on the Netlify site and on `127.0.0.1` / `localhost` at any port.
  Risk: another local program serving a page on localhost could read the loudness or disconnect.
  Impact low. Mitigation if wanted (decision for Kuba): remove `localhost` and keep `127.0.0.1`, or
  add a pairing code shown by the extension and typed into the app once.
- No localhost or LAN endpoint was added. `serve.py` is unchanged (see §7 for its own risks).

## 4. Capture lifecycle and data retention

- Capture starts only from the icon click; Chrome shows its own capture indicator.
- Hide ≠ disconnect: **Ukryj** keeps the capture; **Rozłącz** / **X** / the icon / the command end it
  and release the stream, the AudioContext and the offscreen document.
- Audio is never recorded or stored; the worklet keeps only a running sum of squares for 16 ms.
- `storage.session` holds `{tab, session, since}` and the last reason; cleared when Chrome closes.

## 5. ChatGPT Mode in the app: no paid paths

`configFor('chatgpt')` empties `chat`, `stt`, `tts` and turns off fillers and hands-free. The e2e test
verifies that the app in ChatGPT Mode sends no request to `/chat`, `/tts` or `/stt`. There is no
fallback to another engine: changing engine requires reloading the page. If the page is served by a
local `serve.py` that holds Anthropic or ElevenLabs keys, those keys are not used in ChatGPT Mode
because the page never calls the endpoints that use them.

## 6. Public repository: findings (no values reproduced)

The SV repository is public. The audit found **household-identifying details in tracked files**,
including the generated public export `docs/chatgpt-overlay/export/04-household-context.md` and its
source sections in `prompts/system.pl.txt`: routines, presence patterns, place names and similar.
No API keys, tokens or real phone numbers were found. The specific locations were reported to Kuba
privately, not in this file.

Decision for Kuba (not taken here): move the household sections of the prompt to the private
`household` store (key U) or to `data/domownicy.md`, stop publishing `04-household-context.md`, and
consider that git history keeps earlier versions.

## 7. Existing app: risks relevant to the three modes (unchanged by this branch)

- `serve.py` has **no authentication**. Bound to `127.0.0.1` by default; with `--host 0.0.0.0` anyone
  on the LAN can use `/chat` (and through it lights and heating), `/stt`, `/tts`, `/home`.
- Cloud hands-free sends every utterance to ElevenLabs and checks the wake word afterwards.
- With `feed:'ha'`, the Home Assistant token sits in browser JavaScript (`config.local.js`); use a
  non-admin user.
- Anyone with the household password can download a decrypted backup and approve code proposals.
- The calendar subscription URL is derived from the household password.
- `start.sh` silently switches Local to Claude and ElevenLabs when key files exist.

## 8. Backup export

- `scripts/chatgpt-memory-from-backup.mjs` runs only locally, on a readable backup the user downloads
  behind the household password; writes to `private/` (git-ignored); uploads nothing.
- The full conversation archive is written only with `--with-logs`.
- Validated against the real backup format with made-up data (`netlify/tests/chatgpt-export.test.mts`).

## 9. Prompt injection and actions

- ChatGPT Mode executes nothing: no text from ChatGPT or any page reaches Alan.
- Future content transfer and the local action router (ROADMAP Phases 2–3) must treat all transferred
  text, links and model output as untrusted: render links as links (never open or execute them
  automatically), require explicit user confirmation for any action with effects, de-duplicate by
  action id, and keep sensitive devices (doors, alarms, locks) out of reach, as `home.json` already does.

## 10. Safety alerts

Alerts come from Home Assistant to the browser (`feeds/ha.js`) with no model in the path and override
studio mode. They work in ChatGPT Mode configuration B exactly as in Local (with `feed:'ha'`); the
overlay alone (configuration A) has none. HA's own sirens and phone notifications should remain the
primary alarm.
