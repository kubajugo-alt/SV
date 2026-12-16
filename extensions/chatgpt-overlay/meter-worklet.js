// Runs on the audio thread: every ~16 ms, the loudness of the captured voice and how its energy is
// spread over three bands (for the mouth's shape), measured from the samples themselves, so it keeps
// its rhythm even when Chrome slows down timers in a page nobody looks at (the offscreen document).
// Only these few numbers leave this thread; the samples are not kept. While the Alan app asks for
// maps and pictures, the samples themselves (16 kHz) go to the offscreen document, to be recognised
// on this computer by the app's own server.
import { scaled, Bands } from './alan/js/voicegate.js';

class Meter extends AudioWorkletProcessor {
  constructor() {
    super();
    this.block = Math.round(sampleRate * 0.016);
    this.bands = new Bands(sampleRate);
    // Samples for speech recognition, at 16 kHz, only while asked (the app's maps and pictures).
    this.hear = false;
    this.step = sampleRate / 16000;
    this.pos = 0; this.acc = 0; this.n = 0;
    this.pcm = [];
    this.port.onmessage = ({ data }) => { if (typeof data?.hear === 'boolean') { this.hear = data.hear; this.pcm = []; } };
  }

  down(v) {                                       // average of the samples in each 1/16000 s
    this.acc += v; this.n += 1; this.pos += 1;
    if (this.pos >= this.step) {
      this.pos -= this.step;
      this.pcm.push(Math.max(-32768, Math.min(32767, Math.round((this.acc / this.n) * 32767))));
      this.acc = 0; this.n = 0;
    }
  }

  process(inputs) {
    const channels = inputs[0] || [];
    const frames = channels[0]?.length || 0;
    for (let i = 0; i < frames; i++) {
      let v = 0;
      for (const ch of channels) v += ch[i];
      this.bands.push(v / channels.length);       // tab audio is usually stereo: measure the mix
      if (this.hear) this.down(v / channels.length);
    }
    if (!frames) for (let i = 0; i < 128; i++) { this.bands.push(0); if (this.hear) this.down(0); }   // no input: silence, keep time
    if (this.bands.count >= this.block) {
      const { voice, ...bands } = this.bands.take();
      const message = { level: scaled(voice), bands, time: currentTime };
      if (this.hear) { message.pcm = Int16Array.from(this.pcm); this.pcm = []; }
      this.port.postMessage(message);
    }
    return true;
  }
}

registerProcessor('alan-meter', Meter);
