// Alan's runtime memories, for a ChatGPT Project: run on your own computer with a READABLE backup
// downloaded from the app (key B -> "CZYTELNY JSON"). Writes Markdown to a folder that git ignores.
// Nothing is uploaded anywhere and nothing should be committed: this is private household data.
//   node scripts/chatgpt-memory-from-backup.mjs ~/Downloads/alan-daily-2026-12-16.json [private/chatgpt-project] [--with-logs]
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

const [file, outArg, ...flags] = process.argv.slice(2).filter(Boolean);
if (!file) { console.error("Usage: node scripts/chatgpt-memory-from-backup.mjs <readable-backup.json> [out-dir] [--with-logs]"); process.exit(2); }
const withLogs = [outArg, ...flags].includes("--with-logs");
const out = resolve(outArg && !outArg.startsWith("--") ? outArg : "private/chatgpt-project");
const snap = JSON.parse(readFileSync(file, "utf8"));
const e = snap.entries ?? {};
if (!snap.entries) { console.error("This is not a readable backup (no \"entries\"): download it with \"CZYTELNY JSON\" in the B window."); process.exit(2); }
mkdirSync(out, { recursive: true });

const people = [...new Set([
  ...Object.keys(e).filter((k) => /^(talk|bond|digest|log)\//.test(k)).map((k) => k.split("/")[1]),
  ...Object.keys(e.own?.facts ?? {}), ...Object.keys(e.own?.jottings ?? {}),
])].sort();
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const day = (iso) => String(iso ?? "").slice(0, 10);
const lines = [];
const add = (...xs) => lines.push(...xs);

add(`# 5. Conversation-derived memories (PRIVATE)`, "", `> From the app's backup of ${day(snap.at)}. Private household data: keep it out of any public repository.`,
  "> These are what Alan noted, kept and wrote himself while talking with the household. Nothing here is invented by the export.", "");
for (const p of people) {
  add(`## ${cap(p)}`, "");
  const talk = e[`talk/${p}`];
  if (talk?.notes) add("### Notatki Alana z rozmów", "", talk.notes.trim(), "");
  const facts = e.own?.facts?.[p];
  if (facts?.length) add("### Zapamiętane na prośbę", "", ...facts.map((f) => `- ${f}`), "");
  const jottings = e.own?.jottings?.[p];
  if (jottings?.length) add("### Notatki zapisane na prośbę", "", ...jottings.map((j) => `- ${day(j.at)}: ${j.text}`), "");
  const bond = e[`bond/${p}`]?.moments;
  if (bond?.length) add("### Dziennik Alana o tej osobie", "", ...bond.map((m) => `- ${day(m.at)}: ${m.text}`), "");
  const digest = e[`digest/${p}`];
  if (digest?.length) add("### Streszczenia dawnych rozmów", "", ...digest.map((d) => `- ${day(d.at)}: ${d.text}`), "");
}
if (e.self?.becoming) add("## Kim się staje (jego własne słowa)", "", e.self.becoming.trim(), "");
const life = e.life;
if (life) {
  add("## Jego własne życie w aplikacji", "");
  if (life.book) add(`- Czyta: ${life.book.author}, „${life.book.title}”, s. ${life.book.page}/${life.book.of}. ${life.book.thoughts ?? ""}`);
  for (const x of (life.entries ?? []).slice(-15)) add(`- ${day(x.at)}${x.kind === "lisbon" ? " (Lizbona)" : ""}: ${x.text}`);
  add("");
}
const own = e.own ?? {};
if (own.favourites?.length) add("## Ulubione zamówienia", "", ...own.favourites.map((f) => `- ${f.name}: ${f.place} — ${f.what}`), "");
if (own.music?.length) add("## Zapamiętana muzyka", "", ...own.music.map((m) => `- ${m.name}`), "");
if (own.placeNotes?.length) add("## Notatki o miejscach", "", ...own.placeNotes.map((n) => `- ${n.name} (${n.town}): ${n.text}`), "");
writeFileSync(join(out, "05-conversation-memories.md"), lines.join("\n") + "\n");

if (typeof e.household === "string" && e.household.trim()) {
  writeFileSync(join(out, "04-household-private.md"), `# 4. Household context (PRIVATE)\n\n> From the app's backup of ${day(snap.at)}: what the household told Alan about themselves (key U in the app).\n\n${e.household.trim()}\n`);
}
if (withLogs) {
  const logs = Object.keys(e).filter((k) => k.startsWith("log/")).sort();
  const text = logs.map((k) => `## ${k}\n\n` + (e[k] ?? []).map((t) => `- [${String(t.at).slice(0, 16).replace("T", " ")}] ${t.role === "user" ? cap(k.split("/")[1]) : "Alan"}: ${t.text}`).join("\n")).join("\n\n");
  writeFileSync(join(out, "05b-conversation-archive.md"), `# Full conversation archive (PRIVATE)\n\n${text}\n`);
}
console.log(`Written to ${out} (private: do not commit). People: ${people.join(", ") || "none"}.${withLogs ? " Full archive included." : " Full conversation archive left out (add --with-logs)."}`);
