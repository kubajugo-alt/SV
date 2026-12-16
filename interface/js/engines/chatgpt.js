// ChatGPT Mode: Alan's room and face, ChatGPT's conversation. The Alan Bridge extension
// (extensions/chatgpt-overlay) captures the ChatGPT tab's audio after the user clicks its icon and
// sends here only the loudness of that voice, never words or audio. This page connects to the
// extension by its fixed id; Chrome lets only the origins the extension lists connect.
// Nothing here calls a model, a speech service or ChatGPT itself.

import { store, signal } from '../store.js';
import { voiceReceiver } from '../voicegate.js';
import { illustrator } from '../illustrate.js';

const LABEL = {
// Kuba talks with Alan, not with a chatbot: the screen names no service (the docs and code do).
  none: 'BRAK POŁĄCZENIA',
  waiting: 'NIE SŁYSZĘ · ⌃⇧V',         // no capture: the bridge's shortcut starts it
  capturing: 'GOTOWY',
  manual: 'WŁĄCZ GŁOS',                // the bridge found no voice button to press
};

export function startChatGPT(config) {
  const receiver = voiceReceiver({ signal, store });
  const pictures = config.show ? illustrator() : null;   // maps and pictures of what is talked about
  let port = null;
  let session = null;
  let retry = 1000;
  const show = (state, warn = state !== 'capturing') => store.set({ engine: { name: 'chatgpt', label: LABEL[state], warn }, alan: 'idle' });

  function connect() {
    // chrome.runtime exists on this page only when an installed extension lists this origin.
    if (!config.bridge || !globalThis.chrome?.runtime?.connect) { show('none'); return; }
    try { port = chrome.runtime.connect(config.bridge, { name: 'alan-app' }); } catch { show('none'); return; }
    port.onMessage.addListener((m) => {
      retry = 1000;
      if (m?.type === 'status') {
        if (m.session !== session) { session = m.session; receiver.reset(); }
        show(!m.capturing ? 'waiting' : m.voice === 'not-found' ? 'manual' : 'capturing');
      }
      if (m?.type === 'level' && session) receiver.level(m);
      if (m?.type === 'speech' && pictures && typeof m.wav === 'string') pictures.phrase(m.wav);
    });
    if (pictures) port.postMessage({ type: 'hear', on: true });
    port.onDisconnect.addListener(() => {
      void chrome.runtime.lastError;      // read, so Chrome does not log it as unhandled
      port = null;
      session = null;
      receiver.reset();
      show('none');
      // The extension's service worker restarted, or the extension is off: try again, more slowly each time.
      setTimeout(connect, retry);
      retry = Math.min(30000, retry * 2);
    });
  }
  connect();
  return {
    /** Ends the capture in the extension (the official ChatGPT conversation is not touched). */
    disconnect: () => port?.postMessage({ type: 'disconnect' }),
  };
}
