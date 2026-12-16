// The loudness of a voice Alan does not produce himself (ChatGPT Voice, captured by the Alan Bridge
// extension) and the decision "he is speaking". One implementation, used by the app (ChatGPT Mode),
// by the extension (copied in by scripts/build-chatgpt-overlay.mjs) and by the tests.

/** Root mean square of a block of samples, scaled like the app's own speech.js (speech RMS ~0.05–0.25 -> ~0.2–1). */
export function level(samples) {
  let sum = 0;
  for (let i = 0; i < samples.length; i++) sum += samples[i] * samples[i];
  return scaled(Math.sqrt(sum / Math.max(1, samples.length)));
}

/** The same scaling for an RMS already computed elsewhere (the audio-thread meter). */
export const scaled = (rms) => Math.min(1, rms * 4);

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

/**
 * Turns level messages ({ level, at, delay }) into Alan's mouth: each is applied when it is heard
 * (`at` + `delay`, wall-clock ms), through the gate. Messages older than `maxAge` are dropped, and
 * reset() (capture ended, session changed) cancels every one still waiting, so a stale burst can
 * never open the mouth afterwards. The store is told only when speaking starts, not 60 times a
 * second; while speaking the deadline is moved on in place (avatar.js reads it every frame), and the
 * store is told again once speaking has ended.
 */
export function voiceReceiver({ signal, store, hold = 60, maxAge = 1000, gate = new Gate(),
  now = () => performance.now(), wall = () => performance.timeOrigin + performance.now() }) {
  let generation = 0;
  let talking = false;
  return {
    reset() {
      generation += 1;
      talking = false;
      Object.assign(gate, new Gate(gate));
      signal.level = 0;
      store.set({ speakingUntil: 0 });
    },
    /** @returns {boolean} whether the message was accepted */
    level(message) {
      const { level: raw, at, delay = 0 } = message || {};
      if (!Number.isFinite(raw) || !Number.isFinite(at)) return false;
      if (wall() - at > maxAge) return false;
      const mine = generation;
      setTimeout(() => {
        if (mine !== generation) return;
        const { level: open, speaking } = gate.push(Math.max(0, Math.min(1, raw)), now());
        signal.level = open;
        if (!speaking) {
          // Speaking just ended: once the deadline passes, tell the page, so its text and status catch up.
          if (talking) { talking = false; setTimeout(() => { if (!talking && mine === generation) store.set({}); }, hold + 10); }
          return;
        }
        talking = true;
        const state = store.get();
        if (now() < state.speakingUntil) state.speakingUntil = now() + hold;
        else store.set({ speakingUntil: now() + hold });
      }, Math.max(0, at + Math.max(0, delay) - wall()));
      return true;
    },
  };
}
