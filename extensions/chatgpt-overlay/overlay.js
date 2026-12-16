// Alan's room over ChatGPT. The animation engine and the voice gate are the app's own (alan/js/,
// copied in by scripts/build-chatgpt-overlay.mjs); only their input changes: the loudness of
// ChatGPT's real voice, measured locally in the offscreen document.
//
// A level is used only if it belongs to the capture of this very tab, running now: the capture's
// session id (chrome.storage.session, written by the service worker) must match the one the level
// carries. An overlay in another ChatGPT tab, or one left over from an earlier capture, stays still.
import { startAvatar } from './alan/js/avatar.js';
import { store, signal } from './alan/js/store.js';
import { voiceReceiver } from './alan/js/voicegate.js';

const CHATGPT = /^https:\/\/(chatgpt\.com|chat\.openai\.com)$/;
const stateEl = document.getElementById('state');
const meter = document.querySelector('#meter i');
const receiver = voiceReceiver({ signal, store });
let tab = null;            // this overlay's tab
let capture = null;        // the running capture, if any (any tab)
let heard = false;

const mine = () => capture !== null && tab !== null && capture.tab === tab;

function showState(ended = '') {
  stateEl.textContent = tab === null ? 'Łączę…'
    : mine() ? (heard ? 'Słucham ChatGPT' : 'Dźwięk podłączony — czekam na głos ChatGPT')
    : `Dźwięk nie jest przechwytywany — kliknij ikonę Alana${ended ? ` (${ended})` : ''}`;
  stateEl.classList.toggle('off', !mine());
}

function follow(next, ended) {
  const before = capture?.session;
  capture = next ?? null;
  if (capture?.session !== before) { receiver.reset(); heard = false; meter.style.width = '0%'; }
  showState(ended);
}

// Levels come through the service worker (a BroadcastChannel would not reach this frame inside
// chatgpt.com: Chrome partitions it by the top-level site). If the worker restarts, connect again.
function onLevel(data) {
  if (data?.type !== 'level' || !mine() || data.session !== capture.session) return;
  if (!receiver.level(data)) return;
  meter.style.width = `${Math.round(Math.min(1, data.level) * 100)}%`;
  if (!heard && data.level > 0.06) { heard = true; showState(); }
}
(function connect() {
  const port = chrome.runtime.connect({ name: 'alan-overlay' });
  port.onMessage.addListener(onLevel);
  port.onDisconnect.addListener(() => setTimeout(connect, 500));
})();

chrome.storage.session.onChanged.addListener((changes) => {
  if ('capture' in changes) follow(changes.capture.newValue, changes.ended?.newValue);
});
(async () => {
  tab = (await chrome.tabs.getCurrent())?.id ?? null;
  const { capture: now = null, ended = '' } = await chrome.storage.session.get(['capture', 'ended']);
  follow(now, ended);
})();

// Idle by default; "speaking" only while ChatGPT's voice is actually heard. Listening and thinking are
// not shown: nothing observable here tells them apart (see docs/chatgpt-overlay/ARCHITECTURE.md).
store.set({ alan: 'idle' });
window.__alan = { signal, store, tab: () => tab };          // for the tests (test/e2e.cjs); read-only use
startAvatar(document.getElementById('entity'), () => false);

// Buttons. Requests to the ChatGPT page go only to a ChatGPT origin, where the content script checks
// they come from this frame. Disconnecting goes to the service worker, which checks it comes from here.
const parentOrigin = [...(location.ancestorOrigins || [])][0] || '';
const parentSays = (alan, value) => { if (CHATGPT.test(parentOrigin)) parent.postMessage({ alan, value }, parentOrigin); };
let gap = 140;
document.getElementById('full').addEventListener('click', () => parentSays('fullscreen'));
document.getElementById('hide').addEventListener('click', () => parentSays('hide'));
document.getElementById('disconnect').addEventListener('click', () => chrome.runtime.sendMessage({ type: 'alan:disconnect' }).catch(() => {}));
document.getElementById('less').addEventListener('click', () => parentSays('gap', (gap = Math.max(0, gap - 40))));
document.getElementById('more').addEventListener('click', () => parentSays('gap', (gap = Math.min(400, gap + 40))));
chrome.storage.local.get('gap').then(({ gap: saved }) => { if (Number.isFinite(saved)) gap = saved; });
showState();
