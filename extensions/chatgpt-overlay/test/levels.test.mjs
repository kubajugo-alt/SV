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
