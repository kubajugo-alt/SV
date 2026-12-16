# ChatGPT Voice overlay — installation and manual testing

## 1. Requirements

- Google Chrome 116 or newer (desktop), signed in to ChatGPT with your own plan.
- Node.js 18 or newer (only to copy Alan's engine and paintings into the extension).
- This repository on the `feature/chatgpt-avatar-overlay` branch.

## 2. Build

```sh
git clone https://github.com/kubajugo-alt/SV.git && cd SV
git checkout feature/chatgpt-avatar-overlay
node scripts/build-chatgpt-overlay.mjs
```

This copies `interface/js/avatar.js`, `interface/js/store.js` and `interface/art/` into
`extensions/chatgpt-overlay/alan/`. Run it again after pulling changes to Alan.

## 3. Load in Chrome

1. Open `chrome://extensions`, switch on **Developer mode** (top right).
2. **Load unpacked** → choose the folder `extensions/chatgpt-overlay`.
3. Pin "Alan — ChatGPT Voice overlay" to the toolbar (puzzle icon → pin).
4. Optional: `chrome://extensions/shortcuts` to change **Alt+Shift+A** (show/hide Alan).

Use: open `https://chatgpt.com`, click the Alan icon (badge **ON** appears and Alan fills the
page), then start ChatGPT's voice conversation with its own button in the uncovered strip at the
bottom. Click the icon again to stop. To disable entirely: switch the extension off in
`chrome://extensions` — ChatGPT is immediately back to normal.

## 4. Manual test (please report the results)

Prepare: headphones or speakers on; Chrome DevTools not needed except in step 9.

1. **Start.** On chatgpt.com click the Alan icon. Expected: badge "ON"; Alan's room covers the page
   except a strip at the bottom; the overlay's status reads "Słucham ChatGPT" within a second or two.
   If it says "Dźwięk nie jest przechwytywany", note the badge ("!" means capture failed).
2. **Voice controls.** In the bottom strip, start ChatGPT Voice. If its buttons are not visible, use
   ▲ in the overlay toolbar (top right, hover it) to uncover more. Expected: you can start, mute and
   end voice mode without hiding Alan.
3. **Audible.** Ask something. Expected: you hear ChatGPT exactly as without the extension (volume,
   no echo, no doubling, no crackle).
4. **Mouth.** Expected: Alan's mouth moves while ChatGPT speaks and is closed while it is silent;
   your own speaking does not move it. Rate the delay between sound and mouth: none / slight /
   distracting.
5. **Interrupt.** Speak over ChatGPT. Expected: when ChatGPT stops, Alan's mouth closes within about
   half a second.
6. **Idle.** Stay silent for over a minute. Expected: Alan blinks, glances, and after ~40 s starts an
   ambient scene (reading, coffee, smoking…); when ChatGPT speaks again he drops it and talks.
7. **Hide/show.** Press Alt+Shift+A (or *Pokaż ChatGPT*). Expected: the official ChatGPT interface
   appears at once; the shortcut brings Alan back; the conversation continues throughout.
8. **Fullscreen.** *Pełny ekran*. Expected: the whole page goes fullscreen with the bottom strip
   still usable; Esc leaves it.
9. **No network.** `chrome://extensions` → the extension → "Inspect views: offscreen.html" and the
   overlay frame (right-click Alan → Inspect) → Network tab. Expected: no requests besides the
   extension's own files.
10. **Stop.** Click the icon. Expected: badge cleared, Alan hidden, ChatGPT still audible.
11. **Recovery.** With Alan running: (a) reload the ChatGPT tab, (b) navigate the tab to another
    site, (c) close the tab, (d) start Alan in a second ChatGPT tab while the first runs. Note for
    each whether audio is still heard and what the overlay and badge show.
12. **Time of day.** Day (7–16), sunset (16–19) and night rooms follow your clock; to preview, in
    the overlay's console run `window.alanScene = { hour: 12 }` (or 17, 23; `{ doing: 'smoke' }`).

Report: Chrome version, OS, and for each step "as expected" or what happened.

## 5. Automated checks (for development)

```sh
npm test                                            # includes the overlay's unit tests
node extensions/chatgpt-overlay/test/e2e.cjs        # needs Playwright: npx playwright install chromium
```
