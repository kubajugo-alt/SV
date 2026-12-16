// Alan's room over ChatGPT. The animation engine is the app's own (alan/js/avatar.js, copied in by
// scripts/build-chatgpt-overlay.mjs); only its inputs change: the loudness of ChatGPT's real voice,
// measured locally in the offscreen document, instead of the app's own speech.
import { startAvatar } from './alan/js/avatar.js';
import { store, signal } from './alan/js/store.js';
import { Gate } from './levels.js';

const channel = new BroadcastChannel('alan-voice');
const gate = new Gate();
const stateEl = document.getElementById('state');
const meter = document.querySelector('#meter i');
const HOLD = 60;             // ms the "speaking" mode is kept alive after each loud frame (the gate already holds through syllable gaps)
let capturing = null;

function showState() {
  stateEl.textContent = capturing === null ? 'Łączę…' : capturing ? 'Słucham ChatGPT' : 'Dźwięk nie jest przechwytywany — kliknij ikonę Alana';
  stateEl.classList.toggle('off', capturing === false);
}

// A level measured now is heard `delay` ms later (the output's latency): apply it then, so the mouth follows the ear.
channel.addEventListener('message', ({ data }) => {
  if (data?.type === 'status') { capturing = data.on; showState(); if (!data.on) { signal.level = 0; store.set({ speakingUntil: 0 }); } return; }
  if (data?.type !== 'level') return;
  const wait = Math.max(0, (data.at + (data.delay || 0)) - (performance.timeOrigin + performance.now()));
  setTimeout(() => {
    const { level, speaking } = gate.push(data.level, performance.now());
    signal.level = level;
    meter.style.width = `${Math.round(Math.min(1, data.level) * 100)}%`;
    if (speaking) store.set({ speakingUntil: performance.now() + HOLD });
  }, wait);
  if (capturing !== true) { capturing = true; showState(); }
});
channel.postMessage({ type: 'ask' });
setTimeout(() => { if (capturing === null) { capturing = false; showState(); } }, 1500);

// Idle by default; "speaking" only while ChatGPT's voice is actually heard. Listening and thinking are
// not shown: nothing observable here tells them apart (see docs/chatgpt-overlay/ARCHITECTURE.md).
store.set({ alan: 'idle' });
window.__alan = { signal, store };          // for the tests (test/harness.html); read-only use
startAvatar(document.getElementById('entity'), () => false);

const parentSays = (alan, value) => parent.postMessage({ alan, value }, '*');   // only the content script listens, and checks the source
let gap = 140;
document.getElementById('full').addEventListener('click', () => parentSays('fullscreen'));
document.getElementById('hide').addEventListener('click', () => parentSays('hide'));
document.getElementById('less').addEventListener('click', () => parentSays('gap', (gap = Math.max(0, gap - 40))));
document.getElementById('more').addEventListener('click', () => parentSays('gap', (gap = Math.min(400, gap + 40))));
chrome.storage?.local.get('gap').then(({ gap: saved }) => { if (Number.isFinite(saved)) gap = saved; });
showState();
