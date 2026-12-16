// Runs on the audio thread: the loudness of the captured voice every ~16 ms, measured from the
// samples themselves, so it keeps its rhythm even when Chrome slows down timers in a page nobody
// looks at (the offscreen document). Only a number leaves this thread; the samples are not kept.
import { scaled } from './alan/js/voicegate.js';

class Meter extends AudioWorkletProcessor {
  constructor() {
    super();
    this.block = Math.round(sampleRate * 0.016);
    this.sum = 0;
    this.count = 0;
  }

  process(inputs) {
    const channels = inputs[0] || [];
    const frames = channels[0]?.length || 0;
    for (let i = 0; i < frames; i++) {
      let v = 0;
      for (const ch of channels) v += ch[i];
      v /= channels.length;                       // tab audio is usually stereo: measure the mix
      this.sum += v * v;
      this.count += 1;
    }
    if (!frames) this.count += 128;               // no input (stream ended): count silence, keep time
    if (this.count >= this.block) {
      this.port.postMessage({ level: scaled(Math.sqrt(this.sum / this.count)), time: currentTime });
      this.sum = 0;
      this.count = 0;
    }
    return true;
  }
}

registerProcessor('alan-meter', Meter);
