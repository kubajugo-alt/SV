# Alan 2.0 — roadmap

Status as of 2026-12-16 on `feature/chatgpt-avatar-overlay`. Nothing is merged or deployed.

## Phase 1A — validate the prototype ✅ (except live test)

- [x] Phase-one commit preserved (`ca426c0`); regression tests run.
- [x] Capture lifecycle and session isolation audited and fixed (ARCHITECTURE §4).
- [x] Hide vs disconnect; resources released on disconnect.
- [x] Stored state reconciled with Chrome's (`getCapturedTabs`, `onStatusChanged`, offscreen check).
- [x] Audio-thread meter instead of a throttleable timer.
- [x] macOS live test procedure (INSTALLATION.md §4).
- [x] **Live test by Kuba** (TEST-RESULTS.md): capture, mouth, launcher work on the Mac; interruption,
  mute, disconnect, reload and restart not yet reported one by one. Kuba asked to start Phase 2.

## Phase 1B — architecture integration ✅ first step

- [x] Full capability audit (CAPABILITY-MATRIX.md).
- [x] Engine abstraction with capabilities (`interface/js/engines/`).
- [x] ChatGPT Mode in the original app (`?engine=chatgpt`), paid paths off, no fallback.
- [x] Bridge to the app (configuration B) via `externally_connectable`, fixed extension id.
- [x] Shared voice gate (`interface/js/voicegate.js`) used by app and extension.
- [ ] Decision: should the Netlify site get ChatGPT Mode (needs a deploy → Kuba's approval)?

## Phase 2 — multimedia (started 2026-12-16, at Kuba's request: maps and pictures)

- [x] **Local interpretation, first step:** with `?show=1` (the Mac launcher sets it when local speech
  recognition is installed), each phrase of the conversation's voice goes from the bridge to the app,
  whose own server turns it into text (`/hear`, faster-whisper `small`, nothing logged or kept). Names
  in the text (capitalised words) are looked up in Polish Wikipedia; a place with coordinates becomes
  a map card, anything else with an image a picture card (`interface/js/illustrate.js`). A guess from
  the words, not ChatGPT's choice; only shows, never acts. Not yet tested live.

The other methods below remain proposals.

Order of methods, as briefed: reveal ChatGPT alongside Alan → explicit user-authorised transfer →
supported visible content → equivalent cards from verified data → local interpretation.

1. **Alongside view** (smallest): in configuration B, ChatGPT already sits in its own window; add a
   documented window layout (ChatGPT on the laptop, Alan on the TV). In A, the existing hide/show.
2. **Explicit transfer, user-initiated:** the user selects text or a link in ChatGPT and chooses
   "Wyślij do Alana" (context menu, `contextMenus` permission — new, to be approved). The bridge sends
   the selection to the app, which renders it with the existing `ui.js` cards: link → QR card, image
   URL → picture card, address → map card (OSM, as today). Nothing is executed; links are shown, not
   opened. Native ChatGPT widgets, maps and generated images are not assumed exportable; the card
   links back to ChatGPT instead.
3. Music: "saved playlists" buttons from the app's own data (no model), played by `music.js`.

## Phase 3 — local tools (proposed)

- A local action router in the app, engine-independent: explicit triggers only (buttons, keys, a
  phone-friendly form, deterministic phrases typed by the user), reusing the existing schemas
  (`own.py` / `tools.mts`) on whichever server serves the page.
- Confirmation for anything with effects; de-duplication by action id; results shown from the
  server's real answer.
- No second always-on microphone. An optional push-to-talk "Alan command" could later use Local's
  faster-whisper, clearly separate from ChatGPT Voice, after a consent/echo/resource evaluation.
- Home Assistant and physical TV: already available in configuration B as in Local; tool-level
  control (lights, heating) through the router with confirmation. No new device classes without approval.

## Phase 4 — identity and memory

- [x] Exports reviewed and preserved; backup converter validated against the real format; personal
  notes (`own.jottings`) added to the export.
- [ ] Kuba's decision on household details in the public prompt/export (SECURITY §6).
- [ ] ChatGPT adapts categories 1–5 into a Project; AI transparency when sincerely asked.

## Phase 5 — autonomy (proposed)

Morning greeting, evening question, arrival reaction, reminders: local scheduling and pre-written or
locally synthesised lines, silent while ChatGPT is speaking (bridge `speaking`), in studio mode, during
calendar events and at night; spoken lines visibly marked as Alan's own. ChatGPT Voice cannot be
started by an external application; Alan will not try.

## Phase 6 — regression

All three modes; existing features; latency, CPU and stability over hours; limitations documented.

## Decisions waiting for Kuba

1. Results of the live test (INSTALLATION.md §4).
2. Configuration B as the main setup (recommended) — and whether to deploy ChatGPT Mode to Netlify.
3. `localhost` in the bridge's allowed origins, or `127.0.0.1` only, or a pairing code.
4. Household details in the public prompt and export.
5. New permission `contextMenus` for Phase 2 transfer.
6. Policy for Alan's own spoken lines (reminders) while ChatGPT Mode is on: text only (current), chime, or local voice when ChatGPT is silent.
