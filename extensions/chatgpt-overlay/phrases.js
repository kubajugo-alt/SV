// Cuts the captured voice into phrases for speech recognition (ChatGPT Mode's maps and pictures, only
// while the Alan app asks for them). Pure: 16 kHz samples and loudness in, finished phrases out, so
// it can be tested without audio. Phrases are handed on once and not kept.
import { Normaliser } from './alan/js/voicegate.js';

export const RATE = 16000;

export class Phrases {
  constructor({ on = 0.3, off = 0.12, quiet = 700, preroll = 250, longest = 15000, shortest = 600 } = {}) {
    Object.assign(this, { on, off, quiet, preroll, longest, shortest });
    this.normaliser = new Normaliser();
    this.reset();
  }

  reset() {
    this.before = [];          // the last moments before speech, so its first sound is not cut
    this.chunks = null;        // while in a phrase
    this.ms = 0;
    this.voiced = 0;
    this.silent = 0;
  }

  /** One block of samples (Int16Array at 16 kHz) and its loudness (0..1). Returns a finished phrase or null. */
  push(pcm, level) {
    const loud = this.normaliser.push(level);
    const ms = (pcm.length / RATE) * 1000;
    if (!this.chunks) {
      this.before.push(pcm);
      while (this.before.length * ms > this.preroll) this.before.shift();
      if (loud < this.on) return null;
      this.chunks = this.before;
      this.before = [];
      this.ms = this.chunks.length * ms;
      this.voiced = 0;
      this.silent = 0;
      return null;
    }
    this.chunks.push(pcm);
    this.ms += ms;
    if (loud >= this.off) { this.voiced += ms; this.silent = 0; } else this.silent += ms;
    if (this.silent < this.quiet && this.ms < this.longest) return null;
    const done = this.voiced >= this.shortest ? join(this.chunks) : null;
    this.reset();
    return done;
  }
}

function join(chunks) {
  const out = new Int16Array(chunks.reduce((n, c) => n + c.length, 0));
  let at = 0;
  for (const c of chunks) { out.set(c, at); at += c.length; }
  return out;
}

/** 16-bit mono WAV of the samples. */
export function wav(pcm, rate = RATE) {
  const bytes = new Uint8Array(44 + pcm.length * 2);
  const v = new DataView(bytes.buffer);
  const text = (at, s) => [...s].forEach((c, i) => v.setUint8(at + i, c.charCodeAt(0)));
  text(0, 'RIFF'); v.setUint32(4, 36 + pcm.length * 2, true); text(8, 'WAVE');
  text(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  text(36, 'data'); v.setUint32(40, pcm.length * 2, true);
  for (let i = 0; i < pcm.length; i++) v.setInt16(44 + i * 2, pcm[i], true);
  return bytes;
}

/** Base64 of bytes (runtime ports to a web page carry JSON only). */
export function base64(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
