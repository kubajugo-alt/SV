import assert from "node:assert/strict";
import { test } from "node:test";
import { Gate, level } from "../../../interface/js/voicegate.js";

const tone = (amp, n = 1024) => Float32Array.from({ length: n }, (_, i) => amp * Math.sin(i / 5));

test("loudness is scaled like the app's own: speech RMS 0.05-0.25 maps to about 0.2-1", () => {
  assert.equal(level(new Float32Array(1024)), 0);
  assert.ok(Math.abs(level(tone(0.1)) - 0.28) < 0.02);
  assert.equal(level(tone(1)), 1);
});

test("the gate opens on voice, ignores a short click and low hum, and closes only after a real pause", () => {
  const g = new Gate();
  let t = 0;
  const feed = (raw, ms) => { let out; for (const end = t + ms; t < end; t += 16) out = g.push(raw, t); return out; };
  assert.equal(feed(0.02, 300).speaking, false);              // hum below the threshold
  assert.equal(feed(0.5, 16).speaking, false);                // a single loud frame (a click) does not open it
  feed(0, 200);
  assert.equal(feed(0.3, 64).speaking, true);                 // voice opens it within a few frames
  assert.ok(g.push(0.3, t).level > 0.2);
  assert.equal(feed(0, 120).speaking, true);                  // a gap between syllables keeps it open
  assert.equal(feed(0, 400).speaking, false);                 // a real pause closes it
  assert.equal(g.push(0, t).level, 0);                        // and the mouth gets no level while closed
});

import { Normaliser, Bands, visemeOf } from "../../../interface/js/voicegate.js";

test("automatic gain: ChatGPT's quiet voice still opens the mouth wide, and silence stays shut", () => {
  const n = new Normaliser();
  let out = 0;
  for (let i = 0; i < 200; i++) out = n.push(i % 10 < 7 ? 0.12 : 0.04);   // quiet speech, peaks 0.12
  assert.ok(n.push(0.12) > 0.6, "quiet peaks reach a wide mouth");
  assert.equal(n.push(0.005), 0, "noise below the floor is silence");
  assert.ok(out >= 0);
});

// Synthetic sounds: a vowel is a 120 Hz voice through two formants (a sum of harmonics weighted by
// their distance to F1 and F2); a sibilant is noise above 3 kHz.
const RATE = 48000;
function vowel(f1, f2, n = 2400) {
  const weight = (f) => Math.exp(-(((f - f1) / 120) ** 2)) + 0.8 * Math.exp(-(((f - f2) / 150) ** 2)) + 0.02;
  return Float32Array.from({ length: n }, (_, i) => {
    let v = 0;
    for (let h = 1; h * 120 < 5000; h++) v += weight(h * 120) * Math.sin((2 * Math.PI * h * 120 * i) / RATE);
    return v * 0.05;
  });
}
function hiss(n = 2400) {
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
  const hp = new Bands(RATE).filters.hiss;
  return Float32Array.from({ length: n }, () => hp.reduce((y, f) => f.step(y), rnd()) * 0.3);
}
function shape(samples, loud) {
  const b = new Bands(RATE);
  for (const x of samples) b.push(x);
  return visemeOf({ loud, ...b.take() });
}

test("mouth shapes follow the sound: a wide, e/i teeth, o/u rounded, s teeth (approximate)", () => {
  assert.equal(shape(vowel(800, 1200), 0.8), "D");            // a
  assert.ok(["C", "B"].includes(shape(vowel(400, 2000), 0.8)), shape(vowel(400, 2000), 0.8));   // e / i
  assert.ok(["E", "F"].includes(shape(vowel(450, 800), 0.8)), shape(vowel(450, 800), 0.8));     // o
  assert.ok(["E", "F"].includes(shape(vowel(300, 700), 0.4)), shape(vowel(300, 700), 0.4));     // u, quieter
  assert.equal(shape(hiss(), 0.5), "B");                       // s, sz
  assert.equal(visemeOf({ loud: 0.1, closed: 1, open: 1, before: 0.7 }), "A");             // lips closing
});

test("phrases: one stretch of speech with short gaps is one phrase; a click is none", async () => {
  // phrases.js imports ./alan/js/voicegate.js (the built copy); load it only if the build is there.
  const { Phrases, wav, RATE } = await import("../phrases.js").catch(() => ({}));
  if (!Phrases) return;
  const p = new Phrases();
  const block = new Int16Array(256);                         // 16 ms at 16 kHz
  const out = [];
  const feed = (level, ms) => { for (let t = 0; t < ms; t += 16) { const r = p.push(block, level); if (r) out.push(r); } };
  feed(0, 500); feed(0.3, 1200); feed(0, 300); feed(0.3, 800); feed(0, 1000);
  assert.equal(out.length, 1);
  assert.ok(out[0].length / RATE > 2 && out[0].length / RATE < 3.5, `${out[0].length / RATE} s`);
  feed(0.9, 48); feed(0, 1000);                              // a click
  assert.equal(out.length, 1);
  const bytes = wav(new Int16Array([1, -1]));
  assert.equal(new TextDecoder().decode(bytes.subarray(0, 4)), "RIFF");
  assert.equal(bytes.length, 48);
});
