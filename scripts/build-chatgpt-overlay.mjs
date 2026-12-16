// Copies Alan's animation engine and paintings from the app into the Chrome extension, unchanged,
// so the overlay and the app share one engine (and one voice gate):  node scripts/build-chatgpt-overlay.mjs
// Then load extensions/chatgpt-overlay as an unpacked extension (docs/chatgpt-overlay/INSTALLATION.md).
import { cpSync, mkdirSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const out = join(root, "extensions", "chatgpt-overlay", "alan");
rmSync(out, { recursive: true, force: true });
mkdirSync(join(out, "js"), { recursive: true });
for (const file of ["avatar.js", "store.js", "voicegate.js"]) cpSync(join(root, "interface", "js", file), join(out, "js", file));
cpSync(join(root, "interface", "art"), join(out, "art"), { recursive: true });
console.log(`Alan's engine and paintings copied to ${out}`);
