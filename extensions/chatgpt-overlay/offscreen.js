// Captured ChatGPT audio: played straight back so it stays audible (capturing a tab mutes it), and
// measured here, locally, to move Alan's mouth. Every level carries the capture session it belongs
// to, so a page can tell this capture from an earlier one. Levels go out on a BroadcastChannel,
// which only pages of this extension (the overlay, the service worker) can join. Nothing is
// recorded, stored or sent anywhere.

const channel = new BroadcastChannel('alan-voice');
let current = null;   // { session, end }

/**
 * Connects any audio stream: playback and analysis. Small and exported, so a test can feed its own stream.
 * @param {MediaStream} stream
 * @param {{ session: string, onEnded?: (reason: string) => void, playback?: boolean }} options
 */
export async function listen(stream, { session, onEnded, playback = true }) {
  const ctx = new AudioContext({ latencyHint: 'interactive' });
  const source = ctx.createMediaStreamSource(stream);
  if (playback) source.connect(ctx.destination);           // the user keeps hearing ChatGPT
  // Analysis on the voice band only, so clicks, chimes and hum weigh less; measured on the audio thread.
  await ctx.audioWorklet.addModule(new URL('./meter-worklet.js', import.meta.url));
  const high = new BiquadFilterNode(ctx, { type: 'highpass', frequency: 180 });
  const low = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 4000 });
  const meter = new AudioWorkletNode(ctx, 'alan-meter', { numberOfOutputs: 1 });
  const mute = new GainNode(ctx, { gain: 0 });             // keeps the meter in the graph, adds no sound
  source.connect(high).connect(low).connect(meter).connect(mute).connect(ctx.destination);
  meter.port.onmessage = ({ data }) => {
    // What is measured now is heard a little later: tell the receiver how much later.
    const delay = Math.round(((ctx.outputLatency || 0) + (ctx.baseLatency || 0)) * 1000);
    channel.postMessage({ type: 'level', session, level: data.level, at: performance.timeOrigin + performance.now(), delay });
  };
  let ended = false;
  const end = () => {
    if (ended) return;
    ended = true;
    meter.port.onmessage = null;
    stream.getTracks().forEach((t) => t.stop());          // releases the capture
    ctx.close().catch(() => {});
  };
  for (const track of stream.getAudioTracks()) {
    track.addEventListener('ended', () => { if (!ended) { end(); onEnded?.('the tab stopped sharing its audio'); } });
  }
  return { ctx, end };
}

function finish() {
  current?.end();
  current = null;
}

chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (message?.target !== 'offscreen' || sender.id !== chrome.runtime.id) return false;
  if (message.type === 'start') {
    finish();
    const { session } = message;
    navigator.mediaDevices.getUserMedia({
      audio: { mandatory: { chromeMediaSource: 'tab', chromeMediaSourceId: message.streamId } },
      video: false,
    }).then(async (stream) => {
      const listening = await listen(stream, {
        session,
        onEnded: (reason) => {
          if (current?.session === session) current = null;
          chrome.runtime.sendMessage({ type: 'alan:ended', session, reason }).catch(() => {});
        },
      });
      current = { session, end: listening.end };
      reply({ ok: true });
    }).catch((err) => reply({ ok: false, error: String(err?.message || err) }));
    return true;
  }
  if (message.type === 'stop') {
    finish();
    reply({ ok: true });
  }
  if (message.type === 'state') reply({ session: current?.session ?? null });
  return false;
});
