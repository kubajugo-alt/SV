// The ChatGPT Project memory export (scripts/chatgpt-memory-from-backup.mjs) against the backup format
// the app really writes: data stored by the app's own writers, photographed, sealed and opened by
// backup.mts exactly as the B window's "CZYTELNY JSON" does. Made-up data only.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { open, photograph, seal } from "../lib/backup.mts";
import { keepMoment, setBecoming } from "../lib/bond.mts";
import { emptyOwn, memoryStore } from "../lib/store.mts";

test("the memory export reads every kind of memory the app keeps, from a real backup", async () => {
  const store = memoryStore({});
  const at = "2026-11-20T18:00:00.000Z";
  await store.set("talk/kuba", { notes: "NOTATKA-ROZMOWY", turns: [{ role: "user", text: "hej", at }] });
  await store.set("log/kuba/2026-11", [{ role: "user", text: "ZDANIE-Z-ARCHIWUM", at }, { role: "assistant", text: "odpowiedź", at }]);
  await store.set("digest/kuba", [{ at, text: "STRESZCZENIE" }]);
  await keepMoment(store, "kuba", "Wspólny żart o kawie, który Kuba opowiedział.", at);
  await setBecoming(store, "Uczę się cierpliwości przy porannej kawie z domownikami, i dobrze mi z tym.", at);
  await store.set("household", "OPIS-DOMOWNIKOW");
  await store.set("life", { entries: [{ at, kind: "day", text: "Czytał przy oknie do późna." }], book: { title: "Księga", author: "Autor", page: 10, of: 200, thoughts: "" }, mood: null });
  const own = { ...emptyOwn(),
    facts: { kuba: ["FAKT-NA-PROSBE"] },
    jottings: { hubert: [{ text: "NOTATKA-HUBERTA", at }] },
    favourites: [{ name: "Pizza", place: "Lokal", what: "margherita", url: "https://example.org", who: "Kuba", at }],
    music: [{ name: "PLAYLISTA", id: "x", kind: "list" as const, who: "Kuba", at }],
    placeNotes: [{ name: "Kawiarnia", town: "Miasto", text: "NOTATKA-O-MIEJSCU", who: "Kuba", at }],
  };
  await store.set("own", own);

  const dir = mkdtempSync(join(tmpdir(), "alan-export-"));
  try {
    const readable = open(seal(await photograph(store, new Date(at)), "hasło testowe"), "hasło testowe");
    writeFileSync(join(dir, "backup.json"), JSON.stringify(readable, null, 2));
    execFileSync("node", ["scripts/chatgpt-memory-from-backup.mjs", join(dir, "backup.json"), join(dir, "out"), "--with-logs"]);
    const memories = readFileSync(join(dir, "out", "05-conversation-memories.md"), "utf8");
    for (const piece of ["NOTATKA-ROZMOWY", "FAKT-NA-PROSBE", "NOTATKA-HUBERTA", "Wspólny żart o kawie", "STRESZCZENIE", "Uczę się cierpliwości", "Księga", "Czytał przy oknie", "Pizza", "PLAYLISTA", "NOTATKA-O-MIEJSCU", "## Hubert", "## Kuba"]) {
      assert.ok(memories.includes(piece), `missing from the export: ${piece}`);
    }
    assert.match(readFileSync(join(dir, "out", "04-household-private.md"), "utf8"), /OPIS-DOMOWNIKOW/);
    assert.match(readFileSync(join(dir, "out", "05b-conversation-archive.md"), "utf8"), /Kuba: ZDANIE-Z-ARCHIWUM/);
    execFileSync("node", ["scripts/chatgpt-memory-from-backup.mjs", join(dir, "backup.json"), join(dir, "short")]);
    assert.ok(!existsSync(join(dir, "short", "05b-conversation-archive.md")), "the full archive is left out unless asked for");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
