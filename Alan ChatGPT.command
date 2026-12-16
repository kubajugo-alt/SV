#!/bin/bash
# Alan in ChatGPT Mode, on the Mac: double-click this file.
#
# 1. Starts the local server (serve.py --engine none: no models, no paid services), unless it already runs.
# 2. Opens your Alan Sanches ChatGPT Project in a Chrome window. The address is asked once and kept in
#    ~/.alan-chatgpt-url on this Mac only (never in the repository).
# 3. Waits while you click Alan's icon on that tab (Chrome allows audio capture only after a click by
#    you; no script can do it) and start ChatGPT Voice.
# 4. Opens Alan's room in a second window and switches it to full screen.
#
# Closing this Terminal window stops the server it started. The server's log (to check that no
# /chat, /tts or /stt is ever requested) is in ~/Library/Logs/alan-chatgpt-serve.log.

cd "$(dirname "$0")" || exit 1
PORT=8888
APP="http://127.0.0.1:$PORT/?engine=chatgpt"
LOG="$HOME/Library/Logs/alan-chatgpt-serve.log"
URL_FILE="$HOME/.alan-chatgpt-url"

say_box() {   # a dialog; returns non-zero if the user pressed "Przerwij"
  osascript -e "display dialog \"$1\" with title \"Alan\" buttons {\"Przerwij\", \"OK\"} default button \"OK\"" >/dev/null 2>&1
}

# ── 1. Server ─────────────────────────────────────────────────────────────────────────────
SERVER=""
if curl -s -o /dev/null "http://127.0.0.1:$PORT/"; then
  echo "Serwer Alana już działa na porcie $PORT."
else
  echo "Uruchamiam serwer Alana (bez modeli, bez płatnych usług)…"
  mkdir -p "$(dirname "$LOG")"
  python3 serve.py --engine none --port "$PORT" > >(tee -a "$LOG") 2>&1 &
  SERVER=$!
  trap '[ -n "$SERVER" ] && kill "$SERVER" 2>/dev/null' EXIT
  for _ in $(seq 1 40); do
    curl -s -o /dev/null "http://127.0.0.1:$PORT/" && break
    sleep 0.25
  done
  if ! curl -s -o /dev/null "http://127.0.0.1:$PORT/"; then
    say_box "Serwer Alana nie wystartował. Szczegóły w oknie Terminala."
    exit 1
  fi
fi

# ── 2. The ChatGPT project's address (asked once) ─────────────────────────────────────────
CHAT="$(cat "$URL_FILE" 2>/dev/null)"
if [[ "$CHAT" != https://chatgpt.com/* ]]; then
  CHAT="$(osascript -e 'text returned of (display dialog "Wklej adres projektu Alan Sanches w ChatGPT (skopiuj go z paska adresu Chrome):" with title "Alan" default answer "https://chatgpt.com/" buttons {"Przerwij", "OK"} default button "OK")' 2>/dev/null)" || exit 0
  if [[ "$CHAT" != https://chatgpt.com/* ]]; then
    say_box "To nie jest adres z chatgpt.com. Otwieram zwykły ChatGPT."
    CHAT="https://chatgpt.com/"
  else
    printf '%s\n' "$CHAT" > "$URL_FILE"
    chmod 600 "$URL_FILE"
  fi
fi

# ── 3. ChatGPT window, then the user's click ──────────────────────────────────────────────
osascript - "$CHAT" <<'APPLESCRIPT' >/dev/null
on run argv
  tell application "Google Chrome"
    activate
    set w to make new window
    set URL of active tab of w to item 1 of argv
  end tell
end run
APPLESCRIPT

say_box "W oknie ChatGPT:\n\n1. Kliknij ikonę Alana na pasku Chrome (albo puzzel → Alan Bridge).\n2. Włącz rozmowę głosową.\n\nPotem kliknij OK, a pokój Alana otworzy się na pełnym ekranie." || exit 0

# ── 4. Alan's room, full screen ───────────────────────────────────────────────────────────
osascript - "$APP" <<'APPLESCRIPT' >/dev/null
on run argv
  tell application "Google Chrome"
    activate
    set w to make new window
    set URL of active tab of w to item 1 of argv
  end tell
end run
APPLESCRIPT
sleep 2
if ! osascript -e 'tell application "System Events" to tell process "Google Chrome" to set value of attribute "AXFullScreen" of front window to true' >/dev/null 2>&1; then
  say_box "Nie mogę sam włączyć pełnego ekranu (macOS nie dał Terminalowi uprawnienia Dostępność).\n\nNaciśnij ⌃⌘F w oknie Alana. Albo: Ustawienia systemowe → Prywatność i ochrona → Dostępność → włącz Terminal, i uruchom ten plik jeszcze raz."
fi

if [ -n "$SERVER" ]; then
  echo
  echo "Alan działa. Zamknięcie tego okna Terminala zatrzyma serwer."
  wait "$SERVER"
fi
