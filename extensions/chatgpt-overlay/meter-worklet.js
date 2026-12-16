// Runs on the audio thread: every ~16 ms, the loudness of the captured voice and how its energy is
// spread over three bands (for the mouth's shape), measured from the samples themselves, so it keeps
// its rhythm even when Chrome slows down timers in a page nobody looks at (the offscreen document).
// Only these few numbers leave this thread; the samples are not kept.
import { scaled, Bands } from './alan/js/voicegate.js';

class Meter extends AudioWorkletProcessor {
  constructor() {
    super();
    this.block = Math.round(sampleRate * 0.016);
    this.bands = new Bands(sampleRate);
  }

  process(inputs) {
    const channels = inputs[0] || [];
    const frames = channels[0]?.length || 0;
    for (let i = 0; i < frames; i++) {
      let v = 0;
      for (const ch of channels) v += ch[i];
      this.bands.push(v / channels.length);       // tab audio is usually stereo: measure the mix
    }
    if (!frames) for (let i = 0; i < 128; i++) this.bands.push(0);   // no input: silence, keep time
    if (this.bands.count >= this.block) {
      const { voice, ...bands } = this.bands.take();
      this.port.postMessage({ level: scaled(voice), bands, time: currentTime });
    }
    return true;
  }
}

registerProcessor('alan-meter', Meter);
