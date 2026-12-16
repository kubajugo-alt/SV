// The loudness of ChatGPT's voice and the decision "he is speaking", from captured audio.
// Pure functions, shared by the offscreen document (which measures) and the tests.

/** Root mean square of a block of samples, scaled like the app's own speech.js (speech RMS ~0.05–0.25 -> ~0.2–1). */
export function level(samples) {
  let sum = 0;
  for (let i = 0; i < samples.length; i++) sum += samples[i] * samples[i];
  return Math.min(1, Math.sqrt(sum / Math.max(1, samples.length)) * 4);
}

/**
 * Smoothing and a gate with hysteresis, so the mouth neither chatters on noise nor snaps shut between
 * syllables: it opens when the voice has been above `open` for `attackMs`, and closes only after it
 * has stayed below `close` for `holdMs`. Times in milliseconds.
 */
export class Gate {
  constructor({ open = 0.06, close = 0.03, attackMs = 30, holdMs = 140, rise = 0.6, fall = 0.45 } = {}) {
    Object.assign(this, { open, close, attackMs, holdMs, rise, fall });
    this.smoothed = 0;
    this.speaking = false;
    this.above = null;   // since when the level has been over `open`
    this.below = null;   // since when it has been under `close`
  }

  /** Feed one measurement; returns { level (smoothed, 0 when silent), speaking }. */
  push(raw, now) {
    this.smoothed += (raw - this.smoothed) * (raw > this.smoothed ? this.rise : this.fall);
    const v = this.smoothed;
    if (v > this.open) { this.above ??= now; this.below = null; }
    else if (v < this.close) { this.below ??= now; this.above = null; }
    else { this.above = null; this.below = null; }
    if (!this.speaking && this.above !== null && now - this.above >= this.attackMs) this.speaking = true;
    if (this.speaking && this.below !== null && now - this.below >= this.holdMs) this.speaking = false;
    return { level: this.speaking ? v : 0, speaking: this.speaking };
  }
}
