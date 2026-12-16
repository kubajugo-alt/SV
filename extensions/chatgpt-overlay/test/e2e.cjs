// End-to-end check of Alan Bridge in Chromium, without ChatGPT and without tab capture (which needs a
// click on the extension icon): a synthetic voice goes through offscreen.js's own playback and
// analysis, and the test checks Alan's mouth, capture sessions, stale levels, disconnecting, the
// service worker's state check, the overlay on a stand-in ChatGPT page, the Alan app in ChatGPT Mode
// (served by serve.py with no models) and the absence of any outside request.
//   node scripts/build-chatgpt-overlay.mjs && node extensions/chatgpt-overlay/test/e2e.cjs
// Needs Playwright with Chromium (npx playwright install chromium) and python3 for the app part.
const { chromium } = require('playwright');
const { spawn } = require('node:child_process');
const path = require('node:path');
const os = require('node:os');
const fs = require('node:fs');

const EXT = path.resolve(__dirname, '..');
const ROOT = path.resolve(EXT, '..', '..');
const PINNED_ID = 'ongfmnfkkfmbgljnjimomcoamjfpmkko';
const APP_PORT = 8897;
const APP = `http://127.0.0.1:${APP_PORT}`;
const results = [];
const check = (name, ok, detail = '') => { results.push({ name, ok }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function sample(page, ms, read) {
  const out = [];
  const start = Date.now();
  while (Date.now() - start < ms) { out.push(await page.evaluate(read)); await sleep(20); }
  return out;
}
const overlayState = () => ({ at: performance.timeOrigin + performance.now(), level: window.__alan.signal.level, speaking: performance.now() < window.__alan.store.get().speakingUntil });

(async () => {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'alan-bridge-'));
  const ctx = await chromium.launchPersistentContext(profile, {
    headless: true, channel: 'chromium', viewport: { width: 1280, height: 800 },
    args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`, '--autoplay-policy=no-user-gesture-required'],
  });
  const external = [];
  const appPaths = [];
  const fromShow = [];
  ctx.on('request', (r) => {
    const url = r.url();
    if (url.startsWith(APP)) { appPaths.push(new URL(url).pathname); return; }
    let page = '';
    try { page = r.frame()?.url() || ''; } catch { /* a worker's request */ }
    // With ?show=1 (maps and pictures) the page may ask Wikipedia and OpenStreetMap, and nothing else.
    if (/[?&]show=1/.test(page) && /^https:\/\/(pl\.wikipedia\.org|tile\.openstreetmap\.org)\//.test(url)) { fromShow.push(url); return; }
    if (!/^(chrome-extension|data|blob):/.test(url) && !url.startsWith('https://chatgpt.com/')) external.push(url);
  });
  // The stand-in ChatGPT page is served by the test itself; the real site is never contacted.
  await ctx.route('https://chatgpt.com/**', (r) => r.fulfill({ contentType: 'text/html; charset=utf-8',
    body: '<!doctype html><meta charset="utf-8"><body style="margin:0;background:#212121"><footer style="position:fixed;bottom:0;left:0;right:0;height:100px;display:flex;gap:20px;align-items:center;justify-content:center"><button id="mic">mic</button><button id="end">end voice</button><button aria-label="Dictate button" onclick="window.dictated=1">d</button><button aria-label="Start voice mode" onclick="window.voiceClicks=(window.voiceClicks||0)+1">v</button></footer></body>' }));
  let [worker] = ctx.serviceWorkers();
  if (!worker) worker = await ctx.waitForEvent('serviceworker', { timeout: 15000 });
  const id = new URL(worker.url()).host;
  check('extension loads with its fixed id (the app connects to it by this id)', id === PINNED_ID, id);

  const errors = [];
  const open = async (url) => { const p = await ctx.newPage(); p.on('pageerror', (e) => errors.push(`${url}: ${e.message}`)); await p.goto(url); return p; };
  const a = await open(`chrome-extension://${id}/overlay.html`);
  const b = await open(`chrome-extension://${id}/overlay.html`);
  const harness = await open(`chrome-extension://${id}/test/harness.html`);
  await sleep(1500);
  const tabA = await a.evaluate(() => window.__alan.tab());
  check('overlay shows "not capturing" when no capture runs', /nie jest przechwytywany/.test(await a.textContent('#state')));
  const mouth = { x: 580, y: 190, width: 120, height: 100 };
  const rest = await a.screenshot({ clip: mouth });

  // 1. A capture of tab A: A's Alan speaks with the voice, B's (another ChatGPT tab) stays still.
  await harness.evaluate(([t]) => window.run(6, t, 's1'), [tabA]);
  let opened = null;
  const samplesA = [];
  const samplesB = [];
  const t0 = Date.now();
  while (Date.now() - t0 < 8000) {
    const s = await a.evaluate(overlayState);
    samplesA.push(s);
    samplesB.push(await b.evaluate(overlayState));
    if (!opened && s.speaking && s.level > 0.3) opened = await a.screenshot({ clip: mouth });
    await sleep(15);
  }
  const onsets = await harness.evaluate(() => window.onsets);
  const latency = [];
  const release = [];
  for (const on of onsets) {
    const first = samplesA.find((s) => s.at >= on && s.speaking);
    if (first) latency.push(Math.round(first.at - on));
    const quiet = samplesA.find((s) => s.at >= on + 600 && !s.speaking);
    if (quiet) release.push(Math.round(quiet.at - on - 600));
  }
  check('every burst of synthetic voice is detected as speaking', latency.length === onsets.length, `${latency.length}/${onsets.length}`);
  check('mouth opens within 250 ms of the sound (measured with ~20-50 ms polling)', latency.length > 0 && latency.every((l) => l < 250), `${JSON.stringify(latency)} ms`);
  check('mouth closes within 500 ms after the sound stops', release.length > 0 && release.every((r) => r < 500), `${JSON.stringify(release)} ms`);
  const falseOpen = samplesA.filter((s) => onsets.some((on) => s.at > on + 1100 && s.at < on + 1200) && s.speaking).length;
  check('no speaking in the silences between bursts', falseOpen === 0, `${falseOpen} samples`);
  check("Alan's mouth picture changes while he speaks", Boolean(opened) && Buffer.compare(rest, opened) !== 0);
  check('an overlay in another tab ignores this capture', samplesB.every((s) => !s.speaking && s.level === 0));
  check('overlay states that the voice is connected', /Słucham ChatGPT|czekam na głos/.test(await a.textContent('#state')));

  // 2. Levels that are not this capture's, or are stale, never move the mouth.
  await sleep(1500);
  await harness.evaluate(() => window.foreign('another-session'));
  const afterForeign = await sample(a, 300, overlayState);
  check('levels from another capture session are ignored', afterForeign.every((s) => !s.speaking));
  await harness.evaluate(() => window.foreign('s1', 5000));
  const afterStale = await sample(a, 300, overlayState);
  check('levels older than a second are ignored', afterStale.every((s) => !s.speaking));

  // 3. Capture ends.
  await harness.evaluate(() => window.stopAll());
  await sleep(500);
  check('when capture ends the overlay says so and the mouth closes',
    /nie jest przechwytywany/.test(await a.textContent('#state')) && (await a.evaluate(() => window.__alan.signal.level)) === 0);

  // 4. "Rozłącz" in the overlay ends the capture in the service worker (not just hides Alan).
  await harness.evaluate(([t]) => chrome.storage.session.set({ capture: { tab: t, session: 's2', since: Date.now() } }), [tabA]);
  await sleep(300);
  await a.click('#disconnect');
  await sleep(800);
  const afterDisconnect = await harness.evaluate(() => chrome.storage.session.get(['capture', 'ended']));
  check('"Rozłącz" ends the capture in the service worker', !afterDisconnect.capture && /disconnected by you/.test(afterDisconnect.ended || ''), afterDisconnect.ended);

  // 5. A stored capture with no live offscreen document is cleared when a ChatGPT page says hello.
  await harness.evaluate(([t]) => chrome.storage.session.set({ capture: { tab: t, session: 's3', since: Date.now() } }), [tabA]);
  const page = await open('https://chatgpt.com/');
  await sleep(1500);
  const afterCheck = await harness.evaluate(() => chrome.storage.session.get(['capture', 'ended']));
  check("stored capture state is corrected when Chrome holds no such capture", !afterCheck.capture && /no longer running/.test(afterCheck.ended || ''), afterCheck.ended);

  // 6. The overlay on the (stand-in) ChatGPT page.
  await harness.evaluate(async () => { for (const t of await chrome.tabs.query({})) chrome.tabs.sendMessage(t.id, { type: 'alan:show' }).catch(() => {}); });
  await sleep(2000);
  const shown = await page.evaluate(() => { const f = document.getElementById('alan-chatgpt-overlay'); return f && f.style.display === 'block' && f.getBoundingClientRect().height < innerHeight; });
  check('overlay appears over the ChatGPT page, leaving the bottom strip free', Boolean(shown));
  const reachable = await page.evaluate(() => ['mic', 'end'].every((n) => { const el = document.getElementById(n); const r = el.getBoundingClientRect(); return document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) === el; }));
  check("ChatGPT's own controls stay clickable under the overlay", reachable);
  // The overlay inside chatgpt.com gets the voice too. (A BroadcastChannel did not reach this frame
  // on the real site, where Chrome partitions it; levels now come through the service worker.)
  const frame = page.frames().find((f) => f.url().endsWith('/overlay.html'));
  const chatTab = frame ? await frame.evaluate(() => window.__alan.tab()) : null;
  await harness.evaluate(([t]) => window.run(2, t, 's6'), [chatTab]);
  await sleep(300);
  const inFrame = frame ? await sample(frame, 2200, () => ({ level: window.__alan.signal.level, mouth: window.__alan.signal.mouth })) : [];
  await harness.evaluate(() => window.stopAll());
  await sleep(400);
  check('the overlay inside the ChatGPT page moves with the voice', inFrame.some((s) => s.level > 0.2), `max ${Math.max(0, ...inFrame.map((s) => s.level)).toFixed(2)}`);
  const shapes = [...new Set(inFrame.map((s) => s.mouth).filter(Boolean))];
  check('the mouth takes shapes from the sound (bands reach the overlay)', shapes.length > 0, shapes.join(' '));
  // When a capture starts, the bridge presses ChatGPT's own voice button (found by its label), not dictation.
  const pressed = await harness.evaluate(([t]) => chrome.tabs.sendMessage(t, { type: 'alan:voice' }), [chatTab]);
  const clicks = await page.evaluate(() => ({ voice: window.voiceClicks || 0, dictated: window.dictated || 0 }));
  check("ChatGPT's voice button is pressed once, dictation is not", pressed?.result === 'pressed' && clicks.voice === 1 && !clicks.dictated, JSON.stringify({ pressed, clicks }));
  await harness.evaluate(async () => { for (const t of await chrome.tabs.query({})) chrome.tabs.sendMessage(t.id, { type: 'alan:toggle' }).catch(() => {}); });
  await sleep(300);
  check('overlay hides at once (Alt+Shift+A does the same)', (await page.evaluate(() => document.getElementById('alan-chatgpt-overlay').style.display)) === 'none');

  // 7. The Alan app itself in ChatGPT Mode, served by the local server with no models.
  const server = spawn('python3', [path.join(ROOT, 'serve.py'), '--engine', 'none', '--port', String(APP_PORT)], { cwd: ROOT, stdio: 'ignore' });
  let app = null;
  for (let i = 0; i < 30 && !app; i++) {
    await sleep(300);
    try { const res = await fetch(`${APP}/`); if (res.ok) app = true; } catch { /* not yet */ }
  }
  if (!app) {
    check('Alan app (serve.py) starts for the ChatGPT Mode checks', false, 'python3 serve.py did not answer');
  } else {
    const appPage = await open(`${APP}/?engine=chatgpt&boot=0`);
    await sleep(2500);
    const vitals = () => appPage.evaluate(() => document.getElementById('vitals')?.textContent || '');
    check('app in ChatGPT Mode connects to the bridge and says capture is off', /NIE SŁYSZĘ/.test(await vitals()), await vitals());
    await harness.evaluate(([t]) => window.run(4, t, 's4'), [tabA]);
    await sleep(400);
    const states = await sample(appPage, 5000, () => document.body.dataset.alan);
    check('app shows it is ready while a capture runs', /GOTOWY/.test(await vitals()));
    check('the app screen names no chatbot (Kuba talks with Alan)', !/chat\s*gpt/i.test(await appPage.evaluate(() => document.body.innerText)));
    const speaking = states.filter((s) => s === 'speaking').length;
    const stretches = states.filter((s, i) => s === 'speaking' && states[i - 1] !== 'speaking').length;
    check("Alan in the app speaks with each of ChatGPT's 4 bursts and stops between them", stretches === 4 && states.at(-1) !== 'speaking', `${stretches} speaking stretches, ${speaking}/${states.length} samples`);
    await appPage.keyboard.press('KeyX');
    await sleep(800);
    const afterApp = await harness.evaluate(() => chrome.storage.session.get(['capture', 'ended']));
    check('X in the app ends the capture', !afterApp.capture && /Alan app/.test(afterApp.ended || ''), afterApp.ended);
    await harness.evaluate(() => window.session?.end());
    const paid = appPaths.filter((p) => /^\/(chat|tts|stt)\b/.test(p));
    check('app in ChatGPT Mode asks its server for no conversation, voice or hearing', paid.length === 0, paid.join(', '));
    const plain = await open(`${APP}/?boot=0`);
    await sleep(1500);
    check('app without ?engine=chatgpt keeps its usual mode', !/NIE SŁYSZĘ|GOTOWY|BRAK POŁĄCZENIA/.test(await plain.evaluate(() => document.getElementById('vitals')?.textContent || '')));

    // 8. Maps and pictures (?show=1): the voice's phrases go to the page's own server (/hear, stood in
    // for here: no recogniser in this container), the names in the text to Wikipedia (stood in), and a
    // place is shown on a map.
    const heard = [];
    await ctx.route(`${APP}/hear`, async (r) => { heard.push(r.request().postDataBuffer()?.length || 0); await r.fulfill({ contentType: 'application/json', body: JSON.stringify({ text: 'Lizbona jest piękna wieczorem.' }) }); });
    await ctx.route('https://pl.wikipedia.org/**', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify({ query: { pages: { 1: { title: 'Lizbona', coordinates: [{ lat: 38.7223, lon: -9.1393 }] } } } }) }));
    await ctx.route('https://tile.openstreetmap.org/**', (r) => r.fulfill({ contentType: 'image/png', body: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64') }));
    const showPage = await open(`${APP}/?engine=chatgpt&boot=0&show=1`);
    await sleep(2000);
    await harness.evaluate(([t]) => window.run(3, t, 's8'), [tabA]);
    await sleep(6000);
    const card = await showPage.evaluate(() => document.querySelector('#actions .note.map')?.textContent || '');
    check('with ?show=1 a phrase of the voice reaches the local server as audio', heard.length > 0 && heard.every((n) => n > 44), JSON.stringify(heard));
    check('a place named in the conversation is shown on a map', /Lizbona/.test(card), card.slice(0, 80));
    check('maps and pictures ask only Wikipedia and OpenStreetMap', fromShow.length > 0 && fromShow.every((u) => /pl\.wikipedia\.org|tile\.openstreetmap\.org/.test(u)), shown.length);
    await harness.evaluate(() => window.stopAll());
    const quiet = heard.length;
    await harness.evaluate(([t]) => window.run(2, t, 's9'), [tabA]);
    await showPage.close();
    await sleep(4000);
    check('no phrases are cut once no page asks for them', heard.length === quiet, `${heard.length - quiet} more`);
    await harness.evaluate(() => window.stopAll());
  }
  server.kill();

  check('no request leaves the computer (no API of any kind)', external.length === 0, external.slice(0, 3).join(', '));
  check('no script errors', errors.length === 0, errors.join(' | '));
  await ctx.close();
  fs.rmSync(profile, { recursive: true, force: true });
  const failed = results.filter((r) => !r.ok).length;
  console.log(`\n${results.length - failed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
