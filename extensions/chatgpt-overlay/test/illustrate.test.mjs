import assert from "node:assert/strict";
import { test } from "node:test";
import { namesIn, lookUp } from "../../../interface/js/illustrate.js";

test("names: capitalised runs, not sentence openers or people at home", () => {
  assert.deepEqual(namesIn("Oczywiście, Kuba. Lizbona leży nad Tagiem, a Wieża Belém jest piękna."), ["Wieża Belém", "Lizbona", "Tagiem"]);
  assert.deepEqual(namesIn("Tak, to dobry pomysł. Możesz to zrobić jutro."), []);
  assert.deepEqual(namesIn("Alan, pojedźmy do Krakowa"), ["Krakowa"]);
});

const wiki = (page) => async () => ({ ok: true, json: async () => ({ query: { pages: { 1: page } } }) });

test("look-up: a place becomes a map, a thing a picture, a wrong or ambiguous match nothing", async () => {
  assert.equal(await lookUp("Lizbonie", wiki({ title: "Lizbona", coordinates: [{ lat: 38.7223, lon: -9.1393 }] })), "mapa na ekranie: Lizbona @38.72230,-9.13930");
  assert.equal(await lookUp("Mona Lisa", wiki({ title: "Mona Lisa", thumbnail: { source: "https://upload.wikimedia.org/m.jpg" } })), "obraz na ekranie: Mona Lisa https://upload.wikimedia.org/m.jpg");
  assert.equal(await lookUp("Tagiem", wiki({ title: "Portugalia", coordinates: [{ lat: 1, lon: 1 }] })), null);
  assert.equal(await lookUp("Merkury", wiki({ title: "Merkury", pageprops: { disambiguation: "" }, thumbnail: { source: "https://x/y.jpg" } })), null);
});
