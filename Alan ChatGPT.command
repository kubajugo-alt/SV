#!/bin/bash
# Alan in ChatGPT Mode, on the Mac: double-click this file.
#
# 1. Starts the local server (serve.py --engine none: no voice or language model, no paid services),
#    unless it already runs. For maps and pictures of what is talked about, it also loads local speech
#    recognition (faster-whisper, small model); the first time it asks before installing it into .venv
#    in this folder (about 500 MB with the model). Only names then go to Wikipedia, maps come from
#    OpenStreetMap. Without it, Alan works as before, without maps and pictures.
# 2. Opens your Alan Sanches ChatGPT Project in a Chrome window. The address is asked once and kept in
#    ~/.alan-chatgpt-url on this Mac only (never in the repository).
# 3. Presses Alan Bridge's shortcut (⌃⇧V, Control+Shift+V; not ⌥, which types a character such as ◊
#    into ChatGPT when the shortcut is not set) in that window, as you would: Chrome lets an extension capture
#    a tab's audio only after the user clicks its icon or presses its shortcut. The bridge then presses
#    ChatGPT's own voice button. If macOS does not let Terminal press keys, it asks you to do it.
# 4. Opens Alan's room as an app window (no tabs, no address bar) and switches it to full screen.
#
# Closing this Terminal window stops the server it started. The server's log (to check that no
# /chat, /tts or /stt is ever requested) is in ~/Library/Logs/alan-chatgpt-serve.log.

cd "$(dirname "$0")" || exit 1
PORT=8888
APP="http://127.0.0.1:$PORT/?engine=chatgpt"
SHOW=0
LOG="$HOME/Library/Logs/alan-chatgpt-serve.log"
URL_FILE="$HOME/.alan-chatgpt-url"

say_box() {   # a dialog; returns non-zero if the user pressed "Przerwij"
  osascript -e "display dialog \"$1\" with title \"Alan\" buttons {\"Przerwij\", \"OK\"} default button \"OK\"" >/dev/null 2>&1
}

# ── 1. Server, with local speech recognition for maps and pictures ─────────────────────────
PY=python3
[ -x .venv/bin/python ] && PY=.venv/bin/python
if "$PY" -c 'import faster_whisper' 2>/dev/null; then
  SHOW=1
elif osascript -e 'button returned of (display dialog "Mapy i zdjęcia tego, o czym rozmawiacie: Alan potrzebuje rozpoznawania mowy, które działa na tym Macu (za darmo, bez nagrywania). Pobrać je teraz? Jednorazowo około 500 MB, kilka minut." with title "Alan" buttons {"Nie teraz", "Pobierz"} default button "Pobierz")' 2>/dev/null | grep -q Pobierz; then
  echo "Instaluję rozpoznawanie mowy (faster-whisper) w folderze .venv…"
  if python3 -m venv .venv && .venv/bin/python -m pip install --quiet --upgrade pip && .venv/bin/python -m pip install --quiet faster-whisper; then
    PY=.venv/bin/python
    SHOW=1
  else
    say_box "Instalacja się nie udała (szczegóły w Terminalu). Alan działa dalej, tylko bez map i zdjęć."
  fi
fi
[ "$SHOW" = 1 ] && APP="$APP&show=1" && EARS=(--stt-model small) || EARS=(--stt-model none)

SERVER=""
if curl -s -o /dev/null "http://127.0.0.1:$PORT/"; then
  echo "Serwer Alana już działa na porcie $PORT."
else
  echo "Uruchamiam serwer Alana (bez płatnych usług)…"
  [ "$SHOW" = 1 ] && echo "Za pierwszym razem pobiera model rozpoznawania mowy: to może potrwać kilka minut."
  mkdir -p "$(dirname "$LOG")"
  "$PY" serve.py --engine none "${EARS[@]}" --port "$PORT" > >(tee -a "$LOG") 2>&1 &
  SERVER=$!
  trap '[ -n "$SERVER" ] && kill "$SERVER" 2>/dev/null' EXIT
  for _ in $(seq 1 1200); do                     # up to 5 minutes: the first model download
    curl -s -o /dev/null "http://127.0.0.1:$PORT/" && break
    kill -0 "$SERVER" 2>/dev/null || break
    sleep 0.25
  done
  if ! curl -s -o /dev/null "http://127.0.0.1:$PORT/"; then
    say_box "Serwer Alana nie wystartował. Szczegóły w oknie Terminala."
    exit 1
  fi
fi

# ── 2. The ChatGPT project's address (asked once) ─────────────────────────────────────────
CHAT="$(cat "$URL_FILE" 2>/dev/null)"
project() { [[ "$1" =~ ^https://chatgpt\.com/.+ ]]; }   # chatgpt.com alone is not the project
if ! project "$CHAT"; then
  CHAT="$(osascript -e 'text returned of (display dialog "Wklej adres projektu Alan Sanches w ChatGPT.\n\nOtwórz projekt w Chrome, kliknij pasek adresu, ⌘C, a tutaj ⌘V. Adres zaczyna się od chatgpt.com/g/" with title "Alan" default answer "" buttons {"Przerwij", "OK"} default button "OK")' 2>/dev/null)" || exit 0
  CHAT="$(printf '%s' "$CHAT" | tr -d '[:space:]')"
  [[ "$CHAT" == chatgpt.com/* ]] && CHAT="https://$CHAT"
  if project "$CHAT"; then
    printf '%s\n' "$CHAT" > "$URL_FILE"
    chmod 600 "$URL_FILE"
  else
    say_box "To nie jest adres projektu z chatgpt.com. Otwieram zwykły ChatGPT; przy następnym uruchomieniu zapytam znowu."
    CHAT="https://chatgpt.com/"
  fi
fi

# ── 3. ChatGPT window, capture and ChatGPT Voice ────────────────────────────────────────────
osascript - "$CHAT" <<'APPLESCRIPT' >/dev/null
on run argv
  tell application "Google Chrome"
    activate
    set w to make new window
    set URL of active tab of w to item 1 of argv
    repeat 60 times
      if not (loading of active tab of w) then exit repeat
      delay 0.5
    end repeat
  end tell
end run
APPLESCRIPT
sleep 3   # ChatGPT draws its controls after the page has loaded

# ⌃⇧V = Alan Bridge's shortcut (chrome://extensions/shortcuts): starts the capture, then ChatGPT Voice.
if osascript -e 'tell application "Google Chrome" to activate' -e 'delay 0.3' \
     -e 'tell application "System Events" to key code 9 using {control down, shift down}' >/dev/null 2>&1; then
  sleep 4
else
  say_box "macOS nie pozwala Terminalowi naciskać klawiszy (Ustawienia systemowe → Prywatność i ochrona → Dostępność → Terminal).\n\nNa razie zrób to sam: w oknie ChatGPT naciśnij ⌃⇧V (albo kliknij ikonę Alana). Potem OK." || exit 0
fi

# ── 4. Alan's room: an app window (no tabs, no address bar), full screen ─────────────────────
open -na "Google Chrome" --args --app="$APP"
sleep 3
if ! osascript -e 'tell application "System Events" to tell process "Google Chrome" to set value of attribute "AXFullScreen" of front window to true' >/dev/null 2>&1; then
  say_box "Nie mogę sam włączyć pełnego ekranu (macOS nie dał Terminalowi uprawnienia Dostępność).\n\nNaciśnij ⌃⌘F w oknie Alana."
fi

if [ -n "$SERVER" ]; then
  echo
  echo "Alan działa. Zamknięcie tego okna Terminala zatrzyma serwer."
  wait "$SERVER"
fi
