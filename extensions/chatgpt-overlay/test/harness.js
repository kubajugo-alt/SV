// Stands in for tabCapture (which needs a click on the extension icon): a synthetic "voice" stream,
// 600 ms on, 600 ms off, through offscreen.js's own listen(), and the capture state the service
// worker would write. Burst onsets are recorded for latency.
import { listen } from '../offscreen.js';

window.onsets = [];
// Stands in for the offscreen document's part in "hear" (the app's maps and pictures) too.
window.hear = false;
chrome.runtime.onMessage.addListener((m) => {
  if (m?.target === 'offscreen' && m.type === 'hear') { window.hear = Boolean(m.on); window.session?.setHear(window.hear); }
});
window.run = async (bursts, tab, session) => {
  const gen = new AudioContext();
  const out = gen.createMediaStreamDestination();
  const osc = new OscillatorNode(gen, { type: 'sawtooth', frequency: 140 });
  const amp = new GainNode(gen, { gain: 0 });
  osc.connect(amp).connect(out);
  osc.start();
  await chrome.storage.session.set({ capture: { tab, session, since: Date.now() }, ended: '' });
  window.session = await listen(out.stream, { session, hear: window.hear, onEnded: (reason) => { window.ended = reason; } });
  const t0 = gen.currentTime + 0.3;
  window.onsets = [];
  for (let i = 0; i < bursts; i++) {
    const on = t0 + i * 1.2;
    amp.gain.setValueAtTime(0.25, on);
    amp.gain.setValueAtTime(0, on + 0.6);
    window.onsets.push(performance.timeOrigin + performance.now() + (on - gen.currentTime) * 1000);
  }
  return t0;
};
// Ends the stream and the stored capture, as the service worker does when the tab closes.
window.stopAll = async () => { window.session?.end(); await chrome.storage.session.remove('capture'); await chrome.storage.session.set({ ended: 'test: capture ended' }); };
// Loud levels that must be ignored: another session's, or too old.
window.foreign = (session, ageMs = 0, n = 40) => new Promise((done) => {
  const ch = new BroadcastChannel('alan-voice');
  let i = 0;
  const t = setInterval(() => {
    ch.postMessage({ type: 'level', session, level: 0.9, at: performance.timeOrigin + performance.now() - ageMs, delay: 0 });
    if (++i >= n) { clearInterval(t); done(); }
  }, 16);
});
