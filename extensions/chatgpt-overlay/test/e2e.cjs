// End-to-end check of the overlay in Chromium, without ChatGPT and without tab capture (which needs a
// click on the extension icon): a synthetic voice goes through offscreen.js's own playback and
// analysis, and Alan's mouth, the capture-ended state, the overlay on a stand-in ChatGPT page and the
// absence of any network request are checked.
//   node scripts/build-chatgpt-overlay.mjs && node extensions/chatgpt-overlay/test/e2e.cjs
// Needs Playwright with Chromium (npx playwright install chromium).
const { chromium } = require('playwright');
const path = require('node:path');
const os = require('node:os');
const fs = require('node:fs');

const EXT = path.resolve(__dirname, '..');
const results = [];
const check = (name, ok, detail = '') => { results.push({ name, ok, detail }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`); };

(async () => {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'alan-overlay-'));
  const ctx = await chromium.launchPersistentContext(profile, {
    headless: true, channel: 'chromium', viewport: { width: 1280, height: 800 },
    args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`, '--autoplay-policy=no-user-gesture-required'],
  });
  const external = [];
  ctx.on('request', (r) => { if (!/^(chrome-extension|data|blob):/.test(r.url()) && !r.url().startsWith('https://chatgpt.com/')) external.push(r.url()); });
  // The stand-in ChatGPT page is served by the test itself; the real site is never contacted.
  await ctx.route('https://chatgpt.com/**', (r) => r.fulfill({ contentType: 'text/html; charset=utf-8',
    body: '<!doctype html><meta charset="utf-8"><body style="margin:0;background:#212121"><footer style="position:fixed;bottom:0;left:0;right:0;height:100px;display:flex;gap:20px;align-items:center;justify-content:center"><button id="mic">mic</button><button id="end">end voice</button></footer></body>' }));
  let [worker] = ctx.serviceWorkers();
  if (!worker) worker = await ctx.waitForEvent('serviceworker', { timeout: 15000 });
  const id = new URL(worker.url()).host;
  check('extension loads (Manifest V3 service worker running)', Boolean(id));

  const overlay = await ctx.newPage();
  const errors = [];
  overlay.on('pageerror', (e) => errors.push(e.message));
  await overlay.goto(`chrome-extension://${id}/overlay.html`);
  await overlay.waitForTimeout(2500);
  check('overlay shows "not capturing" when no audio comes', /nie jest przechwytywany/.test(await overlay.textContent('#state')));
  const mouth = { x: 580, y: 190, width: 120, height: 100 };
  const rest = await overlay.screenshot({ clip: mouth });

  const harness = await ctx.newPage();
  harness.on('pageerror', (e) => errors.push(e.message));
  await harness.goto(`chrome-extension://${id}/test/harness.html`);
  await harness.evaluate(() => window.run(6));
  const samples = [];
  let open = null;
  const start = Date.now();
  while (Date.now() - start < 8000) {
    const s = await overlay.evaluate(() => ({ at: performance.timeOrigin + performance.now(), level: window.__alan.signal.level, speaking: performance.now() < window.__alan.store.get().speakingUntil }));
    samples.push(s);
    if (!open && s.speaking && s.level > 0.3) open = await overlay.screenshot({ clip: mouth });
    await overlay.waitForTimeout(20);
  }
  const onsets = await harness.evaluate(() => window.onsets);
  const latency = [], release = [];
  for (const on of onsets) {
    const first = samples.find((s) => s.at >= on && s.speaking);
    if (first) latency.push(Math.round(first.at - on));
    const quiet = samples.find((s) => s.at >= on + 600 && !s.speaking);
    if (quiet) release.push(Math.round(quiet.at - on - 600));
  }
  check('every burst of synthetic voice is detected as speaking', latency.length === onsets.length, `${latency.length}/${onsets.length}`);
  check('mouth opens within 250 ms of the sound (measured with ~20-50 ms polling)', latency.every((l) => l < 250), `${JSON.stringify(latency)} ms`);
  check('mouth closes within 500 ms after the sound stops', release.every((r) => r < 500), `${JSON.stringify(release)} ms`);
  const falseOpen = samples.filter((s) => onsets.some((on) => s.at > on + 1100 && s.at < on + 1200) && s.speaking).length;
  check('no speaking in the silences between bursts', falseOpen === 0, `${falseOpen} samples`);
  check('Alan\'s mouth picture changes while he speaks', Boolean(open) && Buffer.compare(rest, open) !== 0);

  await harness.evaluate(() => window.stopAll());
  await overlay.waitForTimeout(500);
  check('when capture ends the overlay says so and the mouth closes',
    /nie jest przechwytywany/.test(await overlay.textContent('#state')) && (await overlay.evaluate(() => window.__alan.signal.level)) === 0);

  const page = await ctx.newPage();
  await page.goto('https://chatgpt.com/');
  await page.waitForTimeout(800);
  await harness.evaluate(async () => { for (const t of await chrome.tabs.query({})) chrome.tabs.sendMessage(t.id, { type: 'alan:show' }).catch(() => {}); });
  await page.waitForTimeout(2000);
  const shown = await page.evaluate(() => { const f = document.getElementById('alan-chatgpt-overlay'); return f && f.style.display === 'block' && f.getBoundingClientRect().height < innerHeight; });
  check('overlay appears over the ChatGPT page, leaving the bottom strip free', Boolean(shown));
  const reachable = await page.evaluate(() => ['mic', 'end'].every((id) => { const b = document.getElementById(id); const r = b.getBoundingClientRect(); return document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) === b; }));
  check("ChatGPT's own controls stay clickable under the overlay", reachable);
  await harness.evaluate(async () => { for (const t of await chrome.tabs.query({})) chrome.tabs.sendMessage(t.id, { type: 'alan:toggle' }).catch(() => {}); });
  await page.waitForTimeout(300);
  check('overlay hides at once (Alt+Shift+A does the same)', (await page.evaluate(() => document.getElementById('alan-chatgpt-overlay').style.display)) === 'none');

  check('no request leaves the browser (no API of any kind)', external.length === 0, external.slice(0, 3).join(', '));
  check('no script errors', errors.length === 0, errors.join(' | '));
  await ctx.close();
  fs.rmSync(profile, { recursive: true, force: true });
  const failed = results.filter((r) => !r.ok).length;
  console.log(`\n${results.length - failed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
