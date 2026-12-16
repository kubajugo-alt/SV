# Alan 2.0 — installation and manual test (macOS)

Two ways to see Alan with ChatGPT Voice, both through the **Alan Bridge** extension:
- **A. Overlay**: Alan's room over the ChatGPT page (extension only).
- **B. Alan app** (recommended): the full Alan app in its own window (or on the TV), ChatGPT in its own tab.

Nothing here calls an API. Nothing is deployed: until Kuba approves, B runs from the local server.

## 1. Requirements

- Google Chrome 116+ on the Mac, signed in to ChatGPT (your Plus account).
- Node.js 18+ and Python 3 (both preinstalled or via Homebrew: `brew install node python`).
- This repository on the branch:

```sh
git clone https://github.com/kubajugo-alt/SV.git && cd SV     # or: cd SV && git fetch && git checkout feature/chatgpt-avatar-overlay
git checkout feature/chatgpt-avatar-overlay
node scripts/build-chatgpt-overlay.mjs                        # copies Alan's engine and paintings into the extension
```

Run the build again after pulling changes.

## 2. Load Alan Bridge in Chrome

1. `chrome://extensions` → **Developer mode** on (top right).
2. **Load unpacked** → folder `extensions/chatgpt-overlay`. If phase one was loaded before, remove it
   first. The ID must read `ongfmnfkkfmbgljnjimomcoamjfpmkko` (the app connects to this ID).
3. Pin "Alan Bridge — ChatGPT Voice" (puzzle icon → pin).
4. Optional, `chrome://extensions/shortcuts`: Alt+Shift+A = show/hide Alan; assign a key to
   "Disconnect ChatGPT's voice from Alan" if you want one.

## 3. Start the Alan app for configuration B

```sh
python3 serve.py --engine none        # in the SV folder; prints: ALAN on http://127.0.0.1:8888/
```

`--engine none` starts the app's page and its local data (timers, reminders) without any voice
model. If your Mac already runs Alan locally (`scripts/start.sh`), use that instead: in ChatGPT Mode
the page never asks the server for conversation, voice or hearing, so no key on the server is used.

Open in Chrome: **`http://127.0.0.1:8888/?engine=chatgpt`** — the panel shows "ROZMOWA …".
For the TV: drag that window to the TV and press the fullscreen key, or start the kiosk with that URL.

### One file for everything (macOS)

Double-click **`Alan ChatGPT.command`** in the SV folder. It:

1. starts `serve.py --engine none` (unless a server already runs on port 8888);
2. opens the ChatGPT project in a Chrome window (the address is asked once and kept only in
   `~/.alan-chatgpt-url` on the Mac);
3. presses Alan Bridge's shortcut **⌃⇧V (Control+Shift+V)** in that window. Chrome starts a tab capture only after the
   user clicks the extension's icon or presses its shortcut; a key pressed through macOS counts as the
   user's. The bridge then presses **ChatGPT's own voice button** (found by its label; if ChatGPT
   changes its page and the button is not found, the app shows "WŁĄCZ GŁOS W CHATGPT" and you press
   it yourself). Turn this off with `chrome.storage.local` `autoVoice: false`;
4. opens `?engine=chatgpt` as an app window (no tabs, no address bar) and makes it full screen.

Pressing keys and full screen need Terminal under System Settings → Privacy & Security → Accessibility;
without it the script asks you to press ⌃⇧V and ⌃⌘F yourself. If ⌃⇧V does nothing, set it in
`chrome://extensions/shortcuts` (Chrome keeps an earlier assignment when an extension is reloaded).
Closing the Terminal window stops the server it started; its log is `~/Library/Logs/alan-chatgpt-serve.log`.
macOS blocks a downloaded script the first time: run
`xattr -d com.apple.quarantine "Alan ChatGPT.command"` in the SV folder, or allow it under
Privacy & Security → "Open Anyway".

## 4. Manual test (please fill in the results)

Use headphones or speakers. Record Chrome version (`chrome://version`) and macOS version.

| # | Step | Expected | Result |
|---|---|---|---|
| 1 | Install (§1–§2) | Extension loads, ID as above, no errors on its card | |
| 2 | Open `https://chatgpt.com`, start a **voice conversation** with ChatGPT's own button | ChatGPT Voice works as usual | |
| 3 | Click the Alan icon on that tab | Badge **ON**; Chrome's capture indicator; Alan's room over ChatGPT with a free strip at the bottom; status "Dźwięk podłączony…" then "Słucham ChatGPT" when it speaks. In the app window (B): "SŁUCHAM CHATGPT" | |
| 4 | Ask something | ChatGPT is **heard exactly as before** (volume, no echo, no doubling, no crackle) | |
| 5 | Watch Alan (A and B) | Mouth moves while ChatGPT speaks, closed in silence; your own voice does not move it. Delay sound→mouth: none / slight / distracting? | |
| 6 | Speak over ChatGPT (interrupt) | When ChatGPT stops, the mouth closes within about half a second | |
| 7 | Mute the microphone with ChatGPT's own control (in the free strip; ▲ widens it) | ChatGPT's control is reachable and works; Alan stays idle while nothing plays | |
| 8 | **Pełny ekran** in the overlay; then Esc | Page goes fullscreen, the bottom strip stays usable; Esc leaves it | |
| 9 | **Ukryj**, then Alt+Shift+A | ChatGPT appears at once and **audio continues**; Alt+Shift+A brings Alan back | |
| 10 | **Rozłącz** (or **X** in the app window) | Badge cleared, capture indicator gone, Alan hidden; ChatGPT still heard normally; app shows "KLIKNIJ IKONĘ ALANA NA CHATGPT" | |
| 11 | Start again; then (a) reload the ChatGPT tab, (b) close it and open a new one, (c) click the icon in a second ChatGPT tab | (a) audio and Alan: what happens? badge? (b) capture ends, app shows it (c) the first tab's capture ends, the second's starts, the first tab's Alan stays still | |
| 12 | Quit Chrome fully (⌘Q) with capture on; reopen | No capture, no badge; app (B) shows "KLIKNIJ IKONĘ…" after reconnecting; clicking the icon works again | |

Also useful: `chrome://extensions` → Alan Bridge → "service worker" → Network tab: no requests.

## 5. Automated checks (development)

```sh
npm ci && npm test                                    # Netlify functions, export, voice gate
node scripts/build-chatgpt-overlay.mjs && node extensions/chatgpt-overlay/test/e2e.cjs   # needs Playwright Chromium and python3
python3 -m unittest discover -s tests                 # the local Python stack
```

## 6. Turning it off

- Hide Alan: **Ukryj** / Alt+Shift+A. Stop capture: **Rozłącz** / **X** / the icon.
- Remove entirely: switch the extension off in `chrome://extensions`. ChatGPT is back to normal at once.
- The app without `?engine=chatgpt` is the usual Alan.
