# Capability matrix — Original, Local and ChatGPT Mode

Every user-facing feature, tool, integration and background process of the SV app, and what each of
the three modes supports. Built from a read-only audit of the code (December 2026) and updated for
ChatGPT Mode as implemented on `feature/chatgpt-avatar-overlay`. "yes" means present in the code;
**verification status** is given per section: unless a row says "tested", it is read from code, not run.

**Modes**
- **Original**: Netlify page plus functions, Claude (Anthropic API) and ElevenLabs (TTS, STT and the phone agent). The page is `interface/`. `netlify/functions/config.mts` replaces `js/config.local.js` with `{cloud:true, home:"", handsfree:false, agendaEvery:15000}`.
- **Local**: `serve.py` serves the same `interface/` plus `/tts`, `/stt`, `/chat`, `/agenda` and `/home`. The mind is `brain.py`, a local LLM through an OpenAI-compatible API (Ollama by default), or `claude_mind.py` when `--mind claude` is set. See "Notes on the Local stack".
- **ChatGPT**: the official ChatGPT Voice in Chrome holds the conversation. The Alan app runs with `?engine=chatgpt` (its own chat, microphone, voice, fillers and initiative off) and receives only the loudness of ChatGPT's voice from the Alan Bridge extension (`extensions/chatgpt-overlay/`), which can also show Alan alone over ChatGPT (overlay). No model or speech API is called by Alan, and nothing triggers a tool. In the tables, "the app" = the Alan app in ChatGPT Mode, "the overlay" = the extension's own view.

**Legend**
- Support: yes / partial / no / n/a.
- "ChatGPT-native" means ChatGPT may answer this itself from its own knowledge or search, but Alan's tool, data store and screen card are not involved.
- Cost is the extra cost on top of the mode's base cost. Original base cost: Anthropic and ElevenLabs usage plus Netlify. Local base cost: hardware and electricity. ChatGPT base cost: a ChatGPT subscription.

---

## 1. Core conversation, voice and presence

| Feature | Existing implementation (file:function) | Dependencies | Original | Local | ChatGPT Mode (app + bridge) | Required modifications for ChatGPT Mode | Extra cost | Security notes | Priority |
|---|---|---|---|---|---|---|---|---|---|
| Conversation (typed / spoken) | `netlify/functions/chat.mts` → `lib/mind.mts:respond/converse` (streams NDJSON); local `serve.py:do_POST` → `brain.py:Brain.respond` (2-pass: `act` then `speak`) or `claude_mind.py:ClaudeBrain.converse` | Cloud: `ANTHROPIC_API_KEY`, model `ALAN_CLAUDE_MODEL` (default `claude-haiku-5-5`). Local: Ollama `mistral-nemo` / `alan-nemo` | yes | yes (local model, no streaming, `CLAIM` guard against faked actions) | yes (by ChatGPT itself) | None for talk; character via ChatGPT Project (`docs/chatgpt-overlay/export/`) | Original: per token; ChatGPT: subscription | Cloud sends prompt, household text, memory notes and tool results to Anthropic | P1 |
| Persona / system prompt | `prompts/system.pl.txt`, `prompts/memories.pl.md`, `prompts/travel.pl.md` → `texts.gen.mjs` (`scripts/netlify-texts.mjs`); FLAT_ONLY sections stripped (`mind.mts:CHARACTER`, `brain.py:Brain.__init__`) | none | yes | yes | partial (static Project instructions; no dynamic "TERAZ" block, no time-gap awareness) | Keep `scripts/export-chatgpt-project.mjs` export current | none | Prompt contains household routines (see §9) | P2 |
| Household description ("co wie o domownikach") | Cloud: Blob `household`, `functions/household.mts`, UI key U `login.js:startHousehold`; Local: `data/domownicy.md` read by `brain.py:household` | none | yes | yes (file, no UI editor) | partial (paste manually into ChatGPT Project/Memory) | Manual export (CHARACTER-MIGRATION.md) | none | Private; cloud copy protected only by shared password | P3 |
| Memory: rolling window + notes fold | `mind.mts:remember` (Blob `talk/<p>`, `log/<p>/<YYYY-MM>`, `digest/<p>`); `brain.py:Memory`, `Brain.fold` (SQLite `data/alan.db`) | LLM call per fold | yes | yes | no (ChatGPT's own memory only) | `scripts/chatgpt-memory-from-backup.mjs` one-off export; no sync | Original: extra LLM calls | Full transcripts kept in Blobs / SQLite | P3 |
| Journal of moments, weekly "kim się staję" | `lib/bond.mts` (Blob `bond/<p>`, `self`), tool `keep_moment`, `reflect-weekly.mts` | LLM | yes | no | no | none feasible without an LLM | Original: weekly LLM call | `OFF_LIMITS` regex guards persona drift | P3 |
| TTS (Alan's voice) | Cloud `functions/tts.mts` (ElevenLabs voice "Roger", flash v2.5, `/with-timestamps` → `X-Mouth-Cues`); Local `serve.py:Chatterbox`/`Piper`/`ElevenLabs` + `synthesise`; page `speech.js:say/speakStream` | `ELEVENLABS_API_KEY`; Local: chatterbox-tts (default), piper, or ElevenLabs if `data/elevenlabs.key` | yes | yes (local engine; ElevenLabs only if key present) | n/a (ChatGPT's own voice) | none | Original: per character | Cloud: text of every spoken line goes to ElevenLabs | P1 |
| Lip sync | Cloud: `lib/voice.mts:cuesFromCharacters`; Local: Rhubarb (`serve.py:mouth_cues`) or word timing (`cues_from_words`) or loudness; page `speech.js` | Rhubarb binary (local, optional) | yes | yes | partial (loudness gate, `interface/js/voicegate.js`, shared by app and extension) | Optional spectral viseme estimation (ARCHITECTURE §4) | none | Tab audio analysed in memory only | P2 |
| STT (push-to-talk, hands-free "Alan…") | Page `mic.js` (Space / M key, wake regex, barge-in, backchannel); Cloud `functions/stt.mts` (ElevenLabs Scribe, `?wake=1` filtered **after** recognition); Local `serve.py:Whisper` (faster-whisper `medium`, first 3 s checked for wake word locally) | `ELEVENLABS_API_KEY`; local faster-whisper | yes | yes | n/a (ChatGPT's microphone) | none (Alan's mic must stay off to avoid double capture) | Original: per audio minute | **Cloud hands-free (`mac-kiosk.sh` sets `handsfree=1`) uploads every utterance to ElevenLabs; the wake filter runs server-side after transcription** | P1 |
| Fillers ("thinking" lines) + topic classifier | `interface/js/fillers.js`, `chat.js:sayFiller`; cloud `mind.mts:fillerTopic` (extra Haiku call per turn) | TTS endpoint; cloud LLM | yes | partial (keyword `topicOf` only; local TTS) | no | n/a (ChatGPT has its own latency) | Original: one extra LLM call per turn | none | P3 |
| Avatar / room animation (scenes, time of day, TV picture, mood) | `interface/js/avatar.js:startAvatar`, `store.js`; mood from `/agenda` (`life.mts`) | none (mood: cloud life-tick) | yes | yes (no mood) | yes (same engine in the app and the overlay; mood from `/agenda` in the cloud app) | none | none | none | P1 |
| Barge-in / interruption memory | `speech.js:interrupt/takeInterrupted`, `chat.mts` `interrupted`, `mind.mts:respond` | — | yes | partial (page aborts, server ignores `interrupted`) | n/a (ChatGPT handles) | none | none | none | P3 |
| Web search inside answers | `mind.mts:ask` adds Anthropic `web_search` tool (max 3 uses) when `ALAN_WEB_SEARCH`≠off | Anthropic server tool | yes | no | ChatGPT-native | none | Original: per search | Search queries go to Anthropic | P3 |
| Sign-in | `functions/session.mts`, `lib/auth.mts` (shared password → HMAC cookie 60 days; rate limit 20/min); `login.js:signIn` | `ALAN_PASSWORD` | yes | n/a (no auth at all) | n/a | — | none | One shared household password. Local `serve.py` has **no auth**; with `--host 0.0.0.0` anyone on the LAN can use `/chat` (and through it HA lights and heating), `/home`, `/stt`, `/tts` | P1 |
| Person switch | `main.js` key P; `config.people` | — | yes | yes | n/a (P still labels the person; ChatGPT has one account) | none | none | Person name sent unauthenticated in body | P3 |
| WhatsApp channel | `functions/whatsapp.mts`, `lib/whatsapp.mts` (Meta Cloud API, HMAC-checked, allow-list `ALAN_WHATSAPP_PEOPLE`; voice notes → Scribe) | Meta WABA token, app secret, ElevenLabs | yes | no | no | n/a (could stay on Original backend) | Meta per-conversation + LLM | Signature verified; allow-listed numbers only | P3 |

---

## 2. Claude tools (cloud `netlify/lib/tools.mts:TOOLS`/`runTool`, 33 tools + `web_search`) and their Python equivalents

Rendering: `ui.js:drawNotes/kindOf` turns tool results ("Wykonano: …") into cards. The card kinds are done/failed, **link with QR** (`qr()`), **map** (`mapCard`, OSM tiles), **picture** (`pictureCard`) and **reminder**. Map and picture also go to the room TV in `avatar.js` (`tv.picture`). Music results go to `music.js` (YouTube IFrame player card plus TV cover). WhatsApp gets text and photos through `lib/whatsapp.mts:shown`.

**General ChatGPT Mode rule:** every row here is triggered only by the LLM's tool call. In ChatGPT Mode it has **no trigger** unless the modification column adds a local, non-LLM one.

| Feature / tool | Existing implementation (file:function) | Dependencies | Original | Local | ChatGPT Mode (app + bridge) | Required modifications for ChatGPT Mode | Extra cost | Security notes | Priority |
|---|---|---|---|---|---|---|---|---|---|
| `set_timer` | `tools.mts:runTool` case; `own.py:Own.set_timer`; card + countdown via `/agenda` (`agenda.js`) | store | yes | yes | no | Overlay timer buttons/hotkeys writing to local `serve.py` (new POST endpoint) or overlay-only timer; visual + chime on expiry | none | — | P1 |
| `set_reminder` (also "alarm/budzik") | `tools.mts` case; `own.py:Own.set_reminder` | store | yes | yes | no | Local form (overlay or phone page) → local store; due items shown by overlay polling `/agenda` | none | — | P1 |
| `show_reminders` / `cancel_reminder` | `tools.mts:showReminders`; `own.py:Own.show_reminders/cancel_reminder` | store | yes | yes | no | List + cancel buttons in overlay panel | none | — | P2 |
| `edit_list` (shopping / shared lists) | `tools.mts` case (Blob `own.lists`); `own.py:Own.edit_list` (SQLite `lists`) | store | yes | yes | no | Small list editor UI (phone-friendly) on local server | none | — | P2 |
| `remember` / `forget` | `tools.mts` (Blob `own.facts`); `own.py` | store | yes | yes | no (ChatGPT-native memory instead) | none; accept ChatGPT memory | none | — | P3 |
| `take_note` / `find_notes` | `tools.mts` (Blob `own.jottings`); `own.py` | store | yes | yes | no | Optional local note form | none | — | P3 |
| `recall_talk` | `tools.mts` (Blob `log/`, `digest/`); `own.py:recall_talk` (SQLite turns) | store | yes | yes | no (ChatGPT's own history) | none | none | — | P3 |
| `set_place` (travel location → weather/time) | `tools.mts` (fixed list + Nominatim + Open-Meteo tz); `own.py:set_place` (fixed list only) | nominatim.openstreetmap.org, open-meteo | yes | partial (17 known places only) | no | Optional selector in local UI | none | Sends free-text place to OSM | P3 |
| `travel_guide` | `tools.mts` + `past.mts:bestSections` over `prompts/travel.pl.md` | none | yes | no (no Python tool) | partial (text exported to Project as knowledge) | Keep export | none | — | P3 |
| `exchange` | `tools.mts` (api.frankfurter.app, ECB); Local: `online.py` source `rates` (NBP) via `check_online` | public APIs, no key | yes | yes (if `--online rates`) | ChatGPT-native | none | none | — | P3 |
| `reading_time` | `tools.mts`; `own.py:reading_time` | none | yes | yes | ChatGPT-native (estimate) | none | none | — | P3 |
| `recall_past` (Alan's biography) | `past.mts:recallPast`; `past.py:Past.recall_past` | `prompts/memories.pl.md` | yes | yes | partial (exported to Project) | Keep export | none | — | P2 |
| `weather` | `tools.mts:weather` (Open-Meteo); Local `online.py:Online.weather` (+ IMGW warnings) | open-meteo, IMGW | yes | yes (if `--online weather`) | ChatGPT-native only | Optional deterministic weather card in overlay polling local server | none | Coordinates only | P2 |
| Air quality | **cloud: none**; Local `online.py` source `air` (GIOŚ station from `online.json`) | api.gios.gov.pl | no | yes (opt-in) | no | Overlay card from local server (needs endpoint) | none | — | P3 |
| News headlines | **cloud: none** (only web_search); Local `online.py` source `news` (RSS in `online.json`), in `brain.py:briefing` | RSS feed | partial (web_search) | yes (opt-in) | ChatGPT-native | none | none | — | P3 |
| Parcels (InPost) | **cloud: none**; Local `online.py` source `parcel` | api-shipx-pl.easypack24.net | no | yes (opt-in) | no | Optional local form | none | Sends tracking number | P3 |
| Wikipedia facts | Cloud: `show_picture` uses Wikipedia, else web_search; Local `wiki.py:Encyclopedia.look_up` (offline Kiwix .zim) and `online.py` `wiki` | libzim + .zim | partial | yes | ChatGPT-native | none | none | Offline .zim leaks nothing | P3 |
| `calendar` (read) | `tools.mts:calendar` (ICS URLs `ALAN_CALENDARS` via `diary.mts` + own events); `diary.py:Diary.calendar` (ICS files/URLs from `data/kalendarze.txt`) | ICS URLs | yes | yes | no | Overlay "today" card from local `/agenda`-like endpoint | none | ICS secret URLs in env/file | P2 |
| `add_event` | `tools.mts` → `gcal.mts:addEvent` (Google service account) or `owncal.mts:newEvent` (Blob `own.events`, published at `/calendar.ics`) | `GOOGLE_CLIENT_EMAIL`, `GOOGLE_PRIVATE_KEY`, `ALAN_CALENDAR_ID` | yes | no (local is read-only) | no | Use Google Calendar directly (phone) | none | Service account write scope `calendar.events` | P3 |
| `change_event` | `tools.mts` → `gcal.mts:changeEvent` / own events (cancel only own events) | same | yes | no | no | same | none | Refuses deleting Google events | P3 |
| `briefing` (day plan) | `tools.mts` case (weather+calendar+reminders); `brain.py:Brain.briefing` (+ news) | above | yes | yes | no | Deterministic morning card in overlay (local server composes text without LLM) | none | — | P2 |
| `request_feature` (self-modification) | `tools.mts` case → Claude Code routine fire (`api.anthropic.com/v1/claude_code/routines/...`) or GitHub issue `[ALAN]` | `ALAN_ROUTINE_ID/TOKEN` or `ALAN_GITHUB_TOKEN` | yes | no | no | none | Original: Claude Code runs | **High-impact: a voice request turns into a code change. It is gated by PR approval (`proposals.mts`, merge only if CI passed)** | P3 |
| `show_link` (QR) | `tools.mts` (https only, ≤600 chars); `ui.js:qr` | none | yes | no | no | n/a | none | LLM picks URLs from search; rendered as clickable link and QR (phishing risk if search is poisoned) | P3 |
| `favourite_food` | `tools.mts` (Blob `own.favourites`) | none | yes | no | no | Optional static favourites page with QR codes (no LLM) | none | Same URL caveat | P3 |
| `show_map` | `tools.mts` (Nominatim) → `ui.js:mapCard` (tile.openstreetmap.org) | OSM | yes | no | no | n/a | none | Query to OSM | P3 |
| `show_picture` | `tools.mts` (pl/en Wikipedia pageimages or direct URL) → `ui.js:pictureCard` + TV | Wikipedia | yes | no | no | n/a | none | Arbitrary https image URL loaded (no-referrer) | P3 |
| `music` (YouTube play/stop/save/list) | `tools.mts` case (`youtubeId`, YouTube Data API search) → `music.js:follow/play` (IFrame API, ducking) | `YOUTUBE_API_KEY` (search only) | yes | no | no | Overlay or local "saved playlists" buttons (data from Blob `own.music` export); ChatGPT audio would mix with music | none (API quota) | — | P3 |
| `keep_moment` | `tools.mts` → `bond.mts:keepMoment` | store | yes | no | no | none | none | — | P3 |
| `ride_link` (Uber deep link) | `tools.mts` case → link/QR card | none | yes | no | no | Static "Uber" QR button possible | none | — | P3 |
| `phone_call` / `call_result` | `tools.mts` cases → `lib/phone.mts:placeCall/callOutcome` (ElevenLabs ConvAI + Twilio); two-step confirmation, 6/day, PL numbers only (`polishNumber`) | `ELEVENLABS_API_KEY`, `ALAN_CALL_AGENT_ID`, `ALAN_CALL_NUMBER_ID`, Twilio | yes | no | no | n/a | Original: per call minute (ElevenLabs + Twilio) | **Real-world action spending money; guarded by confirmation, daily cap, premium-number filter** | P3 |
| `find_place` / `note_place` | `tools.mts` → `places.mts:loadPlaces/findPlaces` (Overpass OSM, Blob `places`), notes in `own.placeNotes` | Overpass API | yes | no | no | n/a (ChatGPT-native search) | none | — | P3 |
| `look_outside` (webcam still) | `mind.mts:converse` → `cameras.mts:lookOutside` (Windy webcams, image sent to Claude) | `WINDY_API_KEY` | yes | no | no | n/a | Original: image tokens | Public webcams only | P3 |
| HA `set_light` | `home.py:Home.set_light` (tool only when `--ha-url`) | Home Assistant REST + token | no (cloud has no HA) | yes | no | Physical switches / HA app / HA dashboard; optional overlay buttons calling HA directly (needs token in extension) | none | Server-side HA token; only entities in `home.json` | P2 |
| HA `set_temperature` | `home.py:Home.set_temperature` (5–28 °C clamp) | HA | no | yes | no | same | none | Clamp prevents extremes | P2 |
| HA `get_home_state` | `home.py:Home.get_home_state` | HA | no | yes | no (but see panel feed §4) | Panel shows state without LLM | none | — | P2 |

---

## 3. UI-level features (`interface/js/*`)

| Feature | Existing implementation (file:function) | Dependencies | Original | Local | ChatGPT Mode (app + bridge) | Required modifications for ChatGPT Mode | Extra cost | Security notes | Priority |
|---|---|---|---|---|---|---|---|---|---|
| Boot sequence + chime | `ui.js:boot/chime` (`?boot=0` skips) | none | yes | yes | yes in the app (`?boot=0` skips); not in the overlay | none | none | Boot text claims "HOME ASSISTANT/ZIGBEE/CZUJNIKI DYMU OK" without checking anything (cosmetic but misleading) | P3 |
| Clock, status line, mode label | `ui.js:render/clock` | none | yes | yes | yes in the app; "ROZMOWA" cell shows the bridge state | done (`ui.js`, `engines/chatgpt.js`) | none | — | P3 |
| Typed chat prompt (Enter/Esc) | `chat.js:startChat` | `/chat` | yes | yes | n/a (hidden: `chat:''`) | none | none | — | P2 |
| Action cards (done/failed/link-QR/map/picture/reminder) | `ui.js:drawNotes/mapCard/pictureCard/qr` | OSM tiles, image hosts | yes | partial (only done/failed/reminder; no map/picture/link tools locally) | partial: renderer present in the app, but nothing produces actions (no tool call) | Phase 2/3: explicit content transfer and local action router (ROADMAP) | none | External images loaded with no-referrer | P2 |
| Timer countdown panel | `ui.js:render` (vitals), `agenda.js` poll (2 s local / 15 s cloud) | `/agenda` | yes | yes | yes in the app (polls its own server's `/agenda`); setting a timer needs a trigger | Phase 3: local timer control (button/hotkey/form) without a model | none | Adds a local network request to the "no network" extension | P1 |
| Spoken due reminders / timers | `agenda.js:poll` → `speech.js:say` | `/agenda` + TTS | yes | yes | partial: shown as text, not spoken, mouth still (`mouthSilently:false`) | Decide policy for a local chime/voice that does not talk over ChatGPT | none | — | P1 |
| Calendar "starts in 10 min" | `diary.py:Diary.soon` via `brain.py:agenda` | ICS | no (cloud `agenda` has no calendar check) | yes | partial (app served by `serve.py`; text only) | none | none | — | P2 |
| Backup stale warning spoken | `functions/agenda.mts` + `backup.mts:staleWarning` | `ALAN_BACKUP_KEY` | yes | n/a | no | n/a | none | — | P3 |
| Initiative: morning greeting + briefing, idle remark, evening question, arrival greeting | `initiative.js:startInitiative/nudge` (key I; hours 8–22, idle 45 min, evening 20:00); server `mind.mts:nudge`, `brain.py:Brain.nudge` (quiet while a calendar event is on) | `/chat` LLM | yes | yes (no `arrived` nudge server-side: `NUDGES` lacks it) | no (turned off: it needs the model) | Phase 5: pre-written lines / local TTS, never over ChatGPT | Original: LLM call per nudge | — | P3 |
| Eyes: webcam face recognition, arrival | `eyes.js:startEyes` (key O; face-api from jsdelivr pinned 1.7.15; descriptors in localStorage) → `alan:nudge` `arrived` | webcam, CDN | yes | partial (server ignores `arrived`) | partial (camera gaze works if enabled; no greeting, initiative is off) | none | none | Face descriptors in browser localStorage; library from CDN at runtime | P3 |
| Studio mode (S) | `main.js` key S; `store.js:isDark`; HA `input_select.flat_state` | none | yes | yes | yes in the app | none | none | Alerts override darkness | P3 |
| Flat modes guest/away/work/night (label only) | `ui.js:FLAT` labels from HA `flat_state` (feed `ha` only) | HA WebSocket | no | partial (only if `feed:'ha'`) | no | Overlay HA subscription | none | Guest/door rules exist only in prompt (FLAT_ONLY) and are **not implemented in code** | P3 |
| Help overlay (? / H) | `help.js` | none | yes | yes | yes in the app (ChatGPT Mode keys not yet listed in help) | Add X to help (small) | none | — | P3 |
| Household editor (U) | `login.js:startHousehold` → `/household` | cloud | yes | no | yes when the app is served by the cloud (no model call) | none | none | Password-protected | P3 |
| Calendar subscribe link (K) | `feed.js` → `functions/calendar.mts` (`/calendar.ics?key=` HMAC of password) | cloud | yes | no | yes when served by the cloud | none | none | **Feed key is derived from `ALAN_PASSWORD`. Rotating the password changes the URL. A leaked URL exposes events** | P3 |
| Proposals approve (Z) | `proposals.js` → `functions/proposals.mts` → `lib/proposals.mts` (merge PR from `alan/*` branch only after CI success) | `ALAN_GITHUB_TOKEN` | yes | no | yes when served by the cloud | none | none | Anyone with the household password can merge code PRs | P3 |
| Backups window (B) | `backups.js` → `functions/backup.mts` (list, manual, download encrypted/plain, restore whole or scoped) | `ALAN_BACKUP_KEY` | yes | no (SQLite file, no backup tooling found) | yes when served by the cloud | none | none | `?plain=1` returns decrypted JSON of all memory to any signed-in browser | P2 |
| Music card + ducking | `music.js` | YouTube IFrame | yes | no (no music tool locally) | partial: player present, no trigger | Phase 2: saved playlists without a model | none | — | P3 |
| Demo feed (keys 0–6) | `feeds/demo.js` | none | yes (`?feed=demo`) | yes | yes | none | none | — | P3 |
| TV picture/music on room TV | `avatar.js` `tv` object, from `ui.js` and `music.js` | — | yes | partial | partial: renderer present, no trigger | Phase 2 | none | — | P3 |

---

## 4. Household: Home Assistant, sensors, safety, TV

| Feature | Existing implementation (file:function) | Dependencies | Original | Local | ChatGPT Mode (app + bridge) | Required modifications for ChatGPT Mode | Extra cost | Security notes | Priority |
|---|---|---|---|---|---|---|---|---|---|
| Sensor panel via server (temp, humidity per room, lights, heating setpoint, presence, CO2, outdoor temp, EcoFlow battery) | `serve.py:do_home` → `home.py:Home.snapshot` (REST `/api/states`, mapping `home.json`); page `home.js:startHome` (30 s poll + after actions); `ui.js:render` (CO2 >1200 and battery <20 % highlighted) | HA URL + token (`--ha-url`, `ALAN_HA_TOKEN`) | no (`config.mts` sets `home:""`; mind.mts says "no sensors") | yes (entity ids in `home.json` are **placeholders**) | yes when the app is served by `serve.py --ha-url` (same as Local) | none | none | HA token stays server-side (good) | P1 |
| Sensor panel via browser WebSocket feed (`feed:'ha'`) | `feeds/ha.js:startHA/buildHandlers` (read-only `get_states`, `subscribe_events state_changed`, custom `alan_avatar` event); entities in `config.js:entities` | HA WS URL + long-lived token in `config.local.js` | no (no token is served; https→ws mixed content) | yes (opt-in, `config.local.js`) | yes with `feed:'ha'` in `config.local.js` (same as Local) | none | none | **HA token sits in browser JS.** The comment asks for a non-admin kiosk user. Example IP in `config.local.example.js:7` | P1 |
| HA-pushed speech/levels (`alan_avatar` event) | `feeds/ha.js` → `speech.js:say/level` | HA automation | no | yes (feed `ha`) | partial: text shown; audio would compete with ChatGPT | Policy decision | none | HA can make the page speak arbitrary text/audio URL | P2 |
| Safety alerts (smoke, CO, water leak) | `config.js:entities.alerts` (6 binary_sensors) → `feeds/ha.js` → `store.alerts` → `store.js:mode`='alert' → `ui.js` red takeover ("DYM/CZAD/WYCIEK WODY", room); `avatar.js` alarm pose and red room; `tv.js` wakes TV; overrides studio dark/silence | HA WS feed only | no | partial (only with `feed:'ha'`; visual only, no siren/voice in code) | same as Local in the app (with `feed:'ha'`); none in the overlay alone | Recommend config B (app window) for any home with alerts; overlay A has none | none | LLM-independent (see §7). Not available in the `/home` REST path | P1 |
| Presence (who is home) | `home.py:snapshot.presence`, `feeds/ha.js` presence → "W DOMU" cell | HA `person.*` | no | yes | yes in the app (same as Local) | none | none | Presence is occupancy info: sensitive | P2 |
| Lights / heating control | §2 `set_light`/`set_temperature` | HA | no | yes (LLM) | no | No LLM trigger: HA app/dashboard or overlay buttons | none | Allow-list in `home.json`; no doors/locks/alarms by design | P2 |
| Samsung TV wake + HDMI switch | `scripts/tv_samsung.py` (WoL + wss://TV:8002 key, HTTP helper on 127.0.0.1:8765 `/show`, CORS allow-list); page `tv.js:startTV` (on wake word, chat, any utterance, any alert; 15 s debounce); `scripts/mac-kiosk.sh` launchd agents | TV on LAN, `?tv=` param | yes (kiosk URL is the Netlify site) | yes | yes in the app (`tv.js`: alerts, reminders); not on ChatGPT speech yet | Optional: wake on bridge "speaking" (small) | none | Helper bound to localhost; CORS origin allow-list includes the public Netlify origin (any page on that origin can switch the TV) | P2 |
| Mac kiosk autostart | `scripts/mac-kiosk.sh`, `scripts/kiosk.sh`, `scripts/launchd/*.plist`, `install.sh` | Chrome, launchd | yes | yes | partial: the app window can autostart with `?engine=chatgpt`; the capture needs a click on the extension icon | Document; cannot be automated (by design of tabCapture) | none | `--use-fake-ui-for-media-stream` auto-grants mic | P2 |
| Air-quality automations (humidifier, purifier, AC) | Only in prompt text (`prompts/system.pl.txt` "JAKOŚĆ POWIETRZA") | — | no | no (not in code) | no | Belongs in HA automations | none | Prompt claims behaviour that does not exist | P3 |
| Door / courier mode, guest mode | Only in prompt text ("DRZWI", "TRYB GOŚCIA") | — | no | no | no | HA automations if wanted | none | Not implemented; good that no door tool exists | P3 |

---

## 5. Background processes

| Feature | Existing implementation (file:function) | Dependencies | Original | Local | ChatGPT Mode (app + bridge) | Required modifications for ChatGPT Mode | Extra cost | Security notes | Priority |
|---|---|---|---|---|---|---|---|---|---|
| life-tick (his day, book, mood, Lisbon news) | `functions/life-tick.mts` (cron `50 1,7,10,13,16,19,22 * * *`) → `mind.mts:live` → `life.mts:absorb` (Blob `life`) | Anthropic (`ALAN_BACKGROUND_MODEL` Haiku) + Open-Meteo | yes | no | no | none (mood could be static) | ~7 Haiku calls/day | — | P3 |
| reflect-weekly | `functions/reflect-weekly.mts` (Sun 04:20 UTC) → `mind.mts:reflect` → `bond.mts:setBecoming` | Anthropic | yes | no | no | none | weekly LLM call | `OFF_LIMITS` guard | P3 |
| backup-nightly | `functions/backup-nightly.mts` (03:40 UTC) → `backup.mts:backUp` (AES-256-GCM, scrypt; Blob store `alan-backups`; weekly offsite to GitHub repo) | `ALAN_BACKUP_KEY`, optional `ALAN_BACKUP_TOKEN/REPO` | yes | no | n/a | Local SQLite backup would need adding if Local becomes the data store | none | Encrypted; offsite copy in a private repo | P2 |
| places-refresh | `functions/places-refresh.mts` (@weekly) → `places.mts:loadPlaces` (Overpass) | Overpass | yes | no | no | none | none | — | P3 |
| Memory fold, digest, journal after turns | `mind.mts:remember` (`context.waitUntil`) / `brain.py:fold` thread | LLM | yes | yes (fold only) | no | none | LLM calls | — | P3 |
| Reminder / timer due check | Page poll `agenda.js` → `tools.mts:agenda` / `own.py:Own.agenda` (no server-side scheduler; **fires only while a page is open and polling**) | page open | yes | yes | yes while the app page is open | none | none | Missed reminders if no page is polling | P1 |
| Phone call outcome report | `tools.mts:agenda` polls ElevenLabs conversation | phone env | yes | no | no | — | — | — | P3 |
| Ollama keep-warm | `brain.py:Brain.keep_warm` (ping every 240 s) | Ollama | n/a | yes | n/a | — | power | — | P3 |
| Initiative timer | `initiative.js` setInterval 20 s (client-side) | `/chat` | yes | yes | no (turned off: it needs the model) | Phase 5: pre-written lines / local TTS, never over ChatGPT | LLM per nudge | — | P3 |

---

## 6. Organisation data: authoritative store per mode

| Data | Original (Netlify Blobs store `alan` unless noted) | Local (`data/` folder, git-ignored) | ChatGPT Mode |
|---|---|---|---|
| Timers / reminders / alarms | `own.reminders` (`seq` ids) | SQLite `data/alan.db` table `reminders` | none (would need Local) |
| Shopping / shared lists | `own.lists` | `alan.db` `lists` | none |
| Remembered facts | `own.facts[person]` | `alan.db` `facts` | ChatGPT memory |
| Notes (jottings) | `own.jottings[person]` | `alan.db` `jottings` | none |
| Conversation window / notes | `talk/<person>` | `alan.db` `turns`, `notes` | ChatGPT history |
| Full transcript log / digests | `log/<person>/<YYYY-MM>`, `digest/<person>` | `alan.db` `turns` | ChatGPT history |
| Current place | `own.place` | `alan.db` `settings.place` | none |
| Calendar (read) | ICS URLs in `ALAN_CALENDARS` (env) | ICS in `data/kalendarze.txt` / `--calendar` | none |
| Calendar (write) | Google Calendar (`ALAN_CALENDAR_ID`) **or** `own.events` served at `/calendar.ics` | n/a (read-only) | Google Calendar directly |
| Favourites (food) | `own.favourites` | n/a | none |
| Saved music | `own.music` | n/a | none |
| Places DB / place notes | `places` (OSM cache) / `own.placeNotes` | n/a | none |
| Phone calls | `own.calls`, `own.pendingCall` | n/a | none |
| Household description | `household` | `data/domownicy.md` | ChatGPT Project text |
| Alan's life / journal / self | `life`, `bond/<person>`, `self` | n/a | none |
| WhatsApp dedupe | `whatsapp/seen` | n/a | n/a |
| Online cache | — | `alan.db` `online_cache` | — |
| Backups | store `alan-backups` (+ GitHub offsite) | none | — |
| Face descriptors | browser localStorage `alan.faces` | same | — |
| Keys | Netlify env | `data/anthropic.key`, `data/elevenlabs.key`, env `ALAN_HA_TOKEN` | — |

Note: the Original and Local stores are **separate and not synchronised**. Moving between modes splits reminders and lists unless one store is made authoritative.

---

## 7. Safety alerts path

- **Source:** Home Assistant binary sensors listed in `interface/js/config.js:61-68` (`entities.alerts`: 2 smoke, 1 CO, 3 leak). The entity ids are defaults or placeholders.
- **Path:** browser `feeds/ha.js:startHA` opens HA's WebSocket with the token from `config.local.js` (sends `get_states` and `subscribe_events state_changed`). In `buildHandlers`, a state of `on` adds the sensor to `store.alerts` and any other state removes it. `store.js:mode()` returns `'alert'` before everything else, and `isDark()` is bypassed so studio mode cannot hide an alert. `ui.js:render` shows the red `#alert` takeover with kind and rooms, ranked CO > smoke > water. `avatar.js` switches to the alarm pose and a red pulsing room. `tv.js` calls the TV helper to wake the TV and switch input. `speech.js:181,240` lets speech through in studio mode while an alert is active.
- **LLM-dependence:** **None.** No model, `/chat` or server is in the path. Only the browser and HA are involved (comment `config.js:60`: "an alert never waits on the LLM").
- **Gaps (from code):**
  1. It works only with `feed: 'ha'`. The default is `'solo'`. **Original Mode never gets alerts**: `config.mts` serves no HA settings, the HTTPS page cannot open `ws://`, and the cloud mind is told "no sensors".
  2. The server `/home` REST snapshot (`home.py:snapshot`) does **not** include alert sensors.
  3. No audible alarm is coded. The alert is visual, plus a spoken line only if an HA automation sends an `alan_avatar` event. The prompt's "speak loudly through all satellites" is not implemented.
  4. The ChatGPT overlay has no feed, so **ChatGPT Mode has no alerts at present**.
- **Recommendation for ChatGPT Mode (P1):** port the alert subscription into the overlay (HA WS with `host_permissions`, token in `chrome.storage.local`), or read a new alerts field from local `serve.py`. Show a full-screen takeover over ChatGPT, and call the TV helper. Keep HA's own sirens and phone notifications as the primary alarm.

---

## 8. Notes on the Local stack

- **Entry:** `scripts/start.sh` runs `.venv/bin/python serve.py` (launchd `pl.alan.server`). `install.sh` installs Ollama via brew, pulls the model, pip-installs `faster-whisper libzim anthropic numpy` (+ `chatterbox-tts`), downloads Rhubarb and optionally a Polish Wikipedia `.zim`.
- **Mind:** `brain.py:Brain` talks to an OpenAI-compatible `/v1/chat/completions` at `--llm-url` (default `http://127.0.0.1:11434`, Ollama). The model is `--llm-model` (default `mistral-nemo`). `start.sh` creates `alan-nemo` (mistral-nemo with `num_ctx 8192`). Each turn runs two passes: a terse tool-dispatch pass (`act`, temperature 0.1, only when `TOOL_HINTS` match or HA is connected), then the in-character reply (`speak`). A `CLAIM` regex rejects claims of actions that no tool performed.
- **Caveat:** `start.sh` **silently switches to Claude** (`ALAN_MIND=claude`, `claude_mind.py`, default model `claude-opus-5-5`) when `data/anthropic.key` exists. It **switches TTS to ElevenLabs** when `data/elevenlabs.key` exists. "Local" is therefore only local when those key files are absent or `ALAN_MIND=local` / `ALAN_ENGINE=chatterbox` are set.
- **TTS:** Chatterbox multilingual by default (`serve.py:Chatterbox`, reference voice `voices/alan.wav`, CUDA/MPS/CPU). Alternatives are Piper (`.onnx` voice) or ElevenLabs (with a Chatterbox fallback). Lip sync uses Rhubarb, word timing, or loudness.
- **STT:** faster-whisper (`serve.py:Whisper`, default model `medium`, `small` when Claude is the mind) with VAD. In wake mode only the first 3 s are transcribed first.
- **Tools available locally:** `own.py` (12 tools), `home.py` (3, only with `--ha-url`), `online.py:check_online` (weather + IMGW warnings, air, rates, wiki, news, parcel; **off unless `--online`**), `wiki.py:look_up` (offline .zim), `past.py:recall_past`, `diary.py` `calendar` (read-only), and `briefing`. **Missing locally** compared with cloud: maps, pictures, links/QR, favourites, music, ride, phone, places, webcams, calendar write, travel guide, request_feature, keep_moment, life/mood, backups, WhatsApp.
- **How the UI connects:** the same `interface/` page is served by `serve.py` (`SimpleHTTPRequestHandler`, root `interface/`). `config.js` uses **relative** endpoints (`tts?text=`, `chat`, `stt`, `home`, `agenda`), so the backend is whichever origin served the page. On Netlify, the function at `/js/config.local.js` injects `cloud:true, home:''`, and the functions answer the same paths. Locally `config.local.js` is an optional git-ignored file (e.g. `feed:'ha'` + HA token). `login.js:signIn` passes through when `/session` is absent. `chat.js` accepts NDJSON streaming (cloud) or a single JSON response (local).
- **Security:** no authentication on `serve.py`. The default bind is `127.0.0.1`, but the docs suggest `--host 0.0.0.0` for "Network B", which exposes chat, HA control through the LLM, and the microphone endpoint on the LAN.

---

## 9. Household-identifying information in public files

The audit found household-identifying details (routines, places, names) in tracked files, including
the public character export. No secrets (keys, tokens, real phone numbers) were found. The list was
reported to Kuba privately and is deliberately not reproduced here; see SECURITY.md §6.

---

## 10. Other observations relevant to planning

- **Cloud and local have different tool sets.** The cloud has 33 tools; local has about 20. Air quality, parcels and news exist only locally. Maps, pictures, music, phone and places exist only in the cloud. A ChatGPT Mode that relies on Local for data inherits the local gaps.
- **Reminders are client-polled.** Without an open page that polls `/agenda`, nothing fires. In ChatGPT Mode the Alan app (configuration B) polls its own server as it always did, so the extension needs no `host_permissions` and still makes no network requests. The overlay alone (configuration A) has no reminders.
- **Server-side `arrived` nudge** exists only in the cloud (`mind.mts:NUDGES`). The Python `NUDGES` dict lacks it, so `eyes.js` arrivals are silently ignored locally.
- **The cloud agenda has no "meeting in 10 min" line.** Python has it (`diary.py:soon`).
- **The overlay posted to its parent with `targetOrigin '*'`.** Fixed: it now posts only to a ChatGPT origin.
- **The repository root also contains unrelated game files** (`alan.js`, `brigitte.js`, `alan-urban-escape (22).html`). They are not part of the assistant and are not published (Netlify publishes `interface/` only).

---

## 11. Verification status

| Area | Status |
|---|---|
| Bridge: sessions, stale levels, disconnect, state check, overlay, app in ChatGPT Mode with the bridge (served by `serve.py --engine none`), no requests to `/chat` `/tts` `/stt` | Tested automatically (`extensions/chatgpt-overlay/test/e2e.cjs`, 25/25), synthetic audio, Chromium headless |
| Original-app regression | `npm test` 42/42 (server side); the app page in its usual mode loads without the ChatGPT label (e2e) |
| Python stack | `python3 -m unittest` (see TEST-RESULTS.md) |
| Real ChatGPT Voice, real Home Assistant, TV, kiosk, Netlify | **Not tested** (no access from the development environment) |
| Every other row | Read from code, not run |
