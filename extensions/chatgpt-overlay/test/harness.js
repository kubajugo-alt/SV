// Stands in for tabCapture (which needs a click on the extension icon): a synthetic "voice" stream,
// 600 ms on, 600 ms off, through offscreen.js's own listen(). Burst onsets are recorded for latency.
import { listen } from '../offscreen.js';

window.onsets = [];
window.run = async (bursts = 6) => {
  const gen = new AudioContext();
  const out = gen.createMediaStreamDestination();
  const osc = new OscillatorNode(gen, { type: 'sawtooth', frequency: 140 });
  const amp = new GainNode(gen, { gain: 0 });
  osc.connect(amp).connect(out);
  osc.start();
  const t0 = gen.currentTime + 0.3;
  for (let i = 0; i < bursts; i++) {
    const on = t0 + i * 1.2;
    amp.gain.setValueAtTime(0.25, on);
    amp.gain.setValueAtTime(0, on + 0.6);
    window.onsets.push(performance.timeOrigin + performance.now() + (on - gen.currentTime) * 1000);
  }
  window.session = listen(out.stream, (reason) => { window.ended = reason; });
  new BroadcastChannel('alan-voice').postMessage({ type: 'status', on: true });
  return t0;
};
// Ends the stream as tab capture ends when the tab closes: the overlay must show it.
window.stopAll = () => { window.session?.end(); new BroadcastChannel('alan-voice').postMessage({ type: 'status', on: false, reason: 'test: capture ended' }); };
