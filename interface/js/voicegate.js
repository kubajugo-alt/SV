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
 * Automatic gain: loudness relative to how loud this voice has been in the last seconds, so the
 * mouth uses all its shapes whatever the capture level (ChatGPT's voice arrives much quieter than
 * Alan's own). The peak follows a louder voice at once and sinks slowly (about a quarter in 10 s at
 * 60 levels a second), never below `minPeak`, so silence and hiss are not blown up; below `floor`
 * nothing counts as voice.
 */
export class Normaliser {
  constructor({ floor = 0.012, minPeak = 0.06, start = 0.15, decay = 0.998, target = 0.85 } = {}) {
    Object.assign(this, { floor, minPeak, decay, target });
    this.peak = start;
  }

  push(raw) {
    if (raw > this.peak) this.peak += (raw - this.peak) * 0.5;
    else this.peak = Math.max(this.minPeak, this.peak * this.decay);
    return raw < this.floor ? 0 : Math.min(1, (raw / this.peak) * this.target);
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
export function voiceReceiver({ signal, store, hold = 60, maxAge = 1000, gate = new Gate(), normaliser = new Normaliser(),
  now = () => performance.now(), wall = () => performance.timeOrigin + performance.now() }) {
  let generation = 0;
  let talking = false;
  let before = 0;
  return {
    reset() {
      generation += 1;
      talking = false;
      before = 0;
      signal.mouth = undefined;
      Object.assign(gate, new Gate(gate));
      signal.level = 0;
      store.set({ speakingUntil: 0 });
    },
    /** @returns {boolean} whether the message was accepted */
    level(message) {
      const { level: raw, at, delay = 0, bands } = message || {};
      if (!Number.isFinite(raw) || !Number.isFinite(at)) return false;
      if (wall() - at > maxAge) return false;
      const loud = normaliser.push(Math.max(0, Math.min(1, raw)));   // in arrival order, before the wait
      const mine = generation;
      setTimeout(() => {
        if (mine !== generation) return;
        const { level: open, speaking } = gate.push(loud, now());
        signal.level = open;
        // The shape follows the sound when the bands came with the level; otherwise avatar.js picks
        // one from the loudness alone, as before.
        signal.mouth = speaking && bands ? visemeOf({ loud: open, ...bands, before }) : undefined;
        before = open;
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

// ── Mouth shapes from the sound itself (Rhubarb's letters, estimated live) ──────────────
// Rhubarb needs the whole recording; ChatGPT's voice arrives live. So each ~16 ms of sound is
// split into three bands and the shape is guessed from where the energy is: hiss above 3 kHz is a
// sibilant or plosive (s, sz, t, k: teeth, B); energy around the second formant (0.9–2.3 kHz) is a
// front vowel (e, i: C or B); energy only low (0.25–0.9 kHz) is a rounded vowel or nasal (o, u, m:
// E or F); otherwise an open vowel (a: D or C); a sudden drop after a loud sound is the lips closing
// (p, b, m: A). An approximation of visemes, not phoneme recognition.

/** A second-order filter (Robert Bristow-Johnson's cookbook), for the band split. */
export class Biquad {
  constructor(type, frequency, sampleRate, q = Math.SQRT1_2) {
    const w = (2 * Math.PI * frequency) / sampleRate;
    const cos = Math.cos(w), alpha = Math.sin(w) / (2 * q);
    const b = type === 'lowpass' ? [(1 - cos) / 2, 1 - cos, (1 - cos) / 2] : [(1 + cos) / 2, -(1 + cos), (1 + cos) / 2];
    const a0 = 1 + alpha;
    this.b0 = b[0] / a0; this.b1 = b[1] / a0; this.b2 = b[2] / a0;
    this.a1 = (-2 * cos) / a0; this.a2 = (1 - alpha) / a0;
    this.x1 = this.x2 = this.y1 = this.y2 = 0;
  }

  step(x) {
    const y = this.b0 * x + this.b1 * this.x1 + this.b2 * this.x2 - this.a1 * this.y1 - this.a2 * this.y2;
    this.x2 = this.x1; this.x1 = x; this.y2 = this.y1; this.y1 = y;
    return y;
  }
}

/**
 * Splits a signal, sample by sample, into the voice band (for loudness) and four bands (for shape),
 * each a band-pass of two high-pass and two low-pass sections (24 dB per octave), so neighbours
 * overlap little: `closed` 250–550 Hz (first formant of i, u, o), `open` 600–1100 Hz (first formant
 * of a), `front` 1700–3000 Hz (second formant of e, i), `hiss` above 3.5 kHz (s, sz, f, t).
 */
export class Bands {
  constructor(sampleRate) {
    const top = Math.min(7500, sampleRate * 0.45);
    const pass = (lo, hi, order = 2) => [
      ...Array.from({ length: order }, () => new Biquad('highpass', lo, sampleRate)),
      ...Array.from({ length: order }, () => new Biquad('lowpass', hi, sampleRate)),
    ];
    this.filters = { voice: pass(180, 4000, 1), closed: pass(250, 550), open: pass(600, 1100), front: pass(1700, 3000), hiss: pass(3500, top) };
    this.reset();
  }

  reset() { this.sums = Object.fromEntries(Object.keys(this.filters).map((k) => [k, 0])); this.count = 0; }

  push(x) {
    for (const [name, chain] of Object.entries(this.filters)) {
      let y = x;
      for (const f of chain) y = f.step(y);
      this.sums[name] += y * y;
    }
    this.count += 1;
  }

  /** RMS of each band since the last take, then starts again. */
  take() {
    const n = Math.max(1, this.count);
    const out = Object.fromEntries(Object.entries(this.sums).map(([k, v]) => [k, Math.sqrt(v / n)]));
    this.reset();
    return out;
  }
}

/**
 * The mouth for one moment of voice: `loud` 0..1 (after gain and gate), the bands' RMS (`closed`,
 * `open`, `front`, `hiss`, see Bands), `before` the previous moment's `loud`. Returns a Rhubarb letter.
 */
export function visemeOf({ loud, closed = 0, open = 0, front = 0, hiss = 0, before = 0 }) {
  if (before > 0.45 && loud < 0.2) return 'A';                   // lips shut after a loud sound: p, b, m
  const total = closed + open + front + hiss;
  if (!(total > 0)) return loud > 0.5 ? 'C' : 'B';
  if (hiss / total > 0.45) return 'B';                             // s, sz, cz, t, k: teeth
  if (hiss / total > 0.25 && loud < 0.4) return 'G';               // f, w: a softer hiss
  const opening = open / (open + closed || 1);
  if (front / total > 0.28) return opening > 0.2 && loud > 0.45 ? 'C' : 'B';   // e / i, y: teeth
  if (opening > 0.55) return loud > 0.5 ? 'D' : 'C';                // a
  return loud > 0.5 ? 'E' : 'F';                                   // o / u, ł, m
}
