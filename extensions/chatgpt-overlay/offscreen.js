// Captured ChatGPT audio: played straight back so it stays audible (capturing a tab mutes it), and
// measured here, locally, to move Alan's mouth. Levels go to the overlay over a BroadcastChannel
// (both are pages of this extension). Nothing is recorded, stored or sent anywhere.
import { level } from './levels.js';

const channel = new BroadcastChannel('alan-voice');
let session = null;

/** Connects any audio stream: playback and analysis. Exported shape kept small so a test can feed its own stream. */
export function listen(stream, onEnded) {
  const ctx = new AudioContext();
  const source = ctx.createMediaStreamSource(stream);
  source.connect(ctx.destination);                       // playback: the user keeps hearing ChatGPT
  // Analysis on the voice band only, so clicks, chimes and hum weigh less.
  const high = new BiquadFilterNode(ctx, { type: 'highpass', frequency: 180 });
  const low = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 4000 });
  const analyser = new AnalyserNode(ctx, { fftSize: 1024, smoothingTimeConstant: 0 });
  source.connect(high).connect(low).connect(analyser);
  const samples = new Float32Array(analyser.fftSize);
  const timer = setInterval(() => {
    analyser.getFloatTimeDomainData(samples);
    // What is measured now is heard a little later: tell the overlay how much later.
    const delay = Math.round(((ctx.outputLatency || 0) + (ctx.baseLatency || 0)) * 1000);
    channel.postMessage({ type: 'level', level: level(samples), at: performance.timeOrigin + performance.now(), delay });
  }, 16);
  for (const track of stream.getAudioTracks()) track.addEventListener('ended', () => onEnded?.('the tab stopped sharing its audio'));
  const end = () => {
    clearInterval(timer);
    stream.getTracks().forEach((t) => t.stop());
    ctx.close().catch(() => {});
  };
  return { ctx, end };
}

function status(on, reason = '') {
  channel.postMessage({ type: 'status', on, reason });
}

chrome.runtime.onMessage.addListener((message, _sender, reply) => {
  if (message?.target !== 'offscreen') return false;
  if (message.type === 'start') {
    session?.end();
    navigator.mediaDevices.getUserMedia({
      audio: { mandatory: { chromeMediaSource: 'tab', chromeMediaSourceId: message.streamId } },
      video: false,
    }).then((stream) => {
      session = listen(stream, (reason) => {
        session?.end();
        session = null;
        status(false, reason);
        chrome.runtime.sendMessage({ type: 'alan:ended', reason }).catch(() => {});
      });
      status(true);
      reply({ ok: true });
    }, (err) => reply({ ok: false, error: String(err?.message || err) }));
    return true;
  }
  if (message.type === 'stop') {
    session?.end();
    session = null;
    status(false, 'stopped');
    reply({ ok: true });
  }
  return false;
});

// The overlay asks on load whether audio is coming.
channel.addEventListener('message', (e) => { if (e.data?.type === 'ask') status(Boolean(session)); });
