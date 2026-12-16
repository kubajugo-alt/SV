// Alan Bridge, the extension's service worker. It starts and stops the capture of a ChatGPT tab's
// audio when the user clicks the extension icon (the user gesture tabCapture requires), shows or hides
// Alan over that tab, and passes the voice's loudness to the Alan app when the app connects
// (ChatGPT Mode, docs/chatgpt-overlay/ARCHITECTURE.md). It never reads ChatGPT's page, its requests,
// cookies or storage.
//
// State: chrome.storage.session `capture` = { tab, session, since } while a capture runs, and `ended`
// = why the last one stopped. Every capture gets a new random session id; levels carry it, so a page
// ignores levels that are not from the capture of its own tab, now.

const CHATGPT = /^https:\/\/(chatgpt\.com|chat\.openai\.com)\//;
const OFFSCREEN = 'offscreen.html';
const OVERLAY = chrome.runtime.getURL('overlay.html');
// Where the Alan app may connect from (also listed under externally_connectable in the manifest,
// which Chrome enforces; checked again here). Local addresses are the Mac by the TV (serve.py).
const APP_HOSTS = { 'alan-sanches-dom.netlify.app': 'https:', '127.0.0.1': 'http:', localhost: 'http:' };
export const CAPABILITIES = {
  engine: 'chatgpt',
  speaking: 'observed',                  // loudness of the tab's audio output
  interruption: 'observed-as-silence',   // ChatGPT stopping is seen; why it stopped is not
  listening: 'unavailable',
  thinking: 'unavailable',
  text: 'on-request',                   // the voice's phrases, for the app's own local recognition (maps, pictures)
  tools: 'unavailable',
  disconnect: true,
};

let capture = null;            // mirror of storage.session `capture`
const ready = chrome.storage.session.get('capture').then((got) => { capture = got.capture ?? null; });
chrome.storage.session.onChanged.addListener((changes) => {
  if ('capture' in changes) { capture = changes.capture.newValue ?? null; announce(); }
});

async function setCapture(value, ended) {
  await chrome.storage.session.remove('voice');                  // belongs to one capture only
  if (value) await chrome.storage.session.set({ capture: value });
  else await chrome.storage.session.remove('capture');
  if (ended !== undefined) await chrome.storage.session.set({ ended });
  capture = value;
}

async function ensureOffscreen() {
  if (await chrome.offscreen.hasDocument()) return;
  await chrome.offscreen.createDocument({
    url: OFFSCREEN,
    reasons: ['USER_MEDIA'],
    justification: 'Plays the captured ChatGPT tab audio back and measures its loudness to move Alan\'s mouth.',
  });
}

async function tellTab(tabId, message) {
  try {
    await chrome.tabs.sendMessage(tabId, message);
  } catch {
    // The tab was open before the extension was installed: no content script yet. activeTab lets us add it.
    await chrome.scripting.executeScript({ target: { tabId }, files: ['content.js'] }).catch(() => {});
    await chrome.tabs.sendMessage(tabId, message).catch(() => {});
  }
}

async function start(tab) {
  const streamId = await chrome.tabCapture.getMediaStreamId({ targetTabId: tab.id });
  await ensureOffscreen();
  const session = crypto.randomUUID();
  const answer = await chrome.runtime.sendMessage({ target: 'offscreen', type: 'start', streamId, session, hear: hearing() });
  if (!answer?.ok) throw new Error(answer?.error || 'capture did not start');
  await setCapture({ tab: tab.id, session, since: Date.now() }, '');
  await chrome.action.setBadgeText({ tabId: tab.id, text: 'ON' });
  await tellTab(tab.id, { type: 'alan:show' });
  await pressVoice(tab.id, session);
}

/**
 * Starts ChatGPT Voice by pressing ChatGPT's own voice button on the page (content.js finds it by its
 * label; no request, no private interface). Kuba asked for this so the launcher needs no click in
 * ChatGPT. Off with chrome.storage.local `autoVoice: false`. The result says only whether a button was
 * pressed, never that the voice is running: that is seen only when ChatGPT is heard.
 */
async function pressVoice(tabId, session) {
  const { autoVoice = true } = await chrome.storage.local.get('autoVoice');
  if (!autoVoice) return;
  const answer = await chrome.tabs.sendMessage(tabId, { type: 'alan:voice' }).catch(() => null);
  if (capture?.session !== session) return;                    // disconnected meanwhile
  await chrome.storage.session.set({ voice: answer?.result || 'not-found' });
  announce();
}

/** Ends the capture and releases everything it held: the stream, the audio context, the offscreen document. */
async function stop(reason = 'stopped') {
  await ready;
  const was = capture;
  await setCapture(null, reason);
  if (await chrome.offscreen.hasDocument()) {
    await chrome.runtime.sendMessage({ target: 'offscreen', type: 'stop' }).catch(() => {});
    await chrome.offscreen.closeDocument().catch(() => {});
  }
  if (was) await chrome.action.setBadgeText({ tabId: was.tab, text: '' }).catch(() => {});
}

/**
 * Makes the stored state agree with Chrome's: a capture is kept only while its offscreen document is
 * alive and holds that session, and Chrome does not report the tab's capture as stopped or failed.
 */
async function reconcile() {
  await ready;
  if (!capture) return;
  const alive = (await chrome.offscreen.hasDocument())
    && (await chrome.runtime.sendMessage({ target: 'offscreen', type: 'state' }).catch(() => null))?.session === capture.session;
  const reported = (await chrome.tabCapture.getCapturedTabs().catch(() => [])).find((t) => t.tabId === capture.tab);
  if (!alive || reported?.status === 'stopped' || reported?.status === 'error') await stop('capture was no longer running');
}
reconcile();   // the service worker (re)started: check what survived

chrome.action.onClicked.addListener(async (tab) => {
  if (!CHATGPT.test(tab.url || '')) {
    await chrome.action.setBadgeText({ tabId: tab.id, text: '?' });
    return;                                         // only ChatGPT's own tab is ever captured
  }
  await reconcile();
  if (capture?.tab === tab.id) { await stop('disconnected by you'); await tellTab(tab.id, { type: 'alan:hide' }); return; }
  if (capture) await stop('moved to another tab');
  try {
    await start(tab);
  } catch (err) {
    await stop(String(err?.message || err));
    await chrome.action.setBadgeText({ tabId: tab.id, text: '!' });
    await tellTab(tab.id, { type: 'alan:show' });
  }
});

chrome.commands.onCommand.addListener(async (command, tab) => {
  if (!tab?.id || !CHATGPT.test(tab.url || '')) return;
  if (command === 'toggle-overlay') await tellTab(tab.id, { type: 'alan:toggle' });
  if (command === 'disconnect') { await ready; if (capture?.tab === tab.id) { await stop('disconnected by you'); await tellTab(tab.id, { type: 'alan:hide' }); } }
});

chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (sender.id !== chrome.runtime.id) return false;
  // A ChatGPT page (re)loaded: is its audio still being captured?
  if (message?.type === 'alan:hello' && sender.tab && CHATGPT.test(sender.url || '')) {
    reconcile().then(() => reply({ capturing: capture?.tab === sender.tab.id }));
    return true;
  }
  // The overlay's "Rozłącz" button: only the overlay page itself may ask.
  if (message?.type === 'alan:disconnect' && sender.url?.startsWith(OVERLAY) && sender.tab) {
    (async () => {
      await ready;
      if (capture?.tab === sender.tab.id) await stop('disconnected by you');
      await tellTab(sender.tab.id, { type: 'alan:hide' });
      reply({ ok: true });
    })();
    return true;
  }
  // From the offscreen document: the stream ended (only the current session counts).
  if (message?.type === 'alan:ended' && sender.url?.startsWith(chrome.runtime.getURL(OFFSCREEN))) {
    ready.then(() => { if (capture?.session === message.session) stop(message.reason || 'capture ended'); });
  }
  return false;
});

chrome.tabCapture.onStatusChanged.addListener(async (info) => {
  await ready;
  if (capture && info.tabId === capture.tab && (info.status === 'stopped' || info.status === 'error')) await stop('Chrome ended the capture');
});
chrome.tabs.onRemoved.addListener(async (tabId) => { await ready; if (tabId === capture?.tab) await stop('tab closed'); });
chrome.tabs.onUpdated.addListener(async (tabId, change) => {
  await ready;
  if (tabId !== capture?.tab) return;
  if (change.url && !CHATGPT.test(change.url)) await stop('left ChatGPT');
  else if (change.status === 'complete') await chrome.action.setBadgeText({ tabId, text: 'ON' }).catch(() => {});   // a reload clears a tab's badge
});

// ── Bridge to the Alan app (ChatGPT Mode) ──────────────────────────────────────────────
// The app connects with chrome.runtime.connect(<this extension's id>). It receives the capture's
// status and the voice's loudness, and may ask for two things: to disconnect the capture, and to
// receive the conversation's phrases (audio) so that its own local server can turn them into text
// for maps and pictures. Phrases are cut only while some app port asks for them.
const apps = new Set();
const listeners = new Set();   // app ports that asked for the conversation's phrases (maps and pictures)
const hearing = () => listeners.size > 0;

/** Tells the offscreen document whether anyone wants phrases; it records none otherwise. */
async function updateHearing() {
  await chrome.runtime.sendMessage({ target: 'offscreen', type: 'hear', on: hearing() }).catch(() => {});   // none open: nothing to tell
}

function appOrigin(sender) {
  try {
    const { protocol, hostname } = new URL(sender.origin || sender.url);
    return APP_HOSTS[hostname] === protocol;
  } catch { return false; }
}

async function status() {
  await ready;
  const { ended = '', voice = '' } = await chrome.storage.session.get(['ended', 'voice']);
  return { type: 'status', capturing: Boolean(capture), session: capture?.session ?? null, reason: capture ? '' : ended, voice: capture ? voice : '' };
}

async function announce() {
  if (!apps.size) return;
  const now = await status();
  for (const port of apps) port.postMessage(now);
}

chrome.runtime.onConnectExternal.addListener(async (port) => {
  if (port.name !== 'alan-app' || !appOrigin(port.sender || {})) { port.disconnect(); return; }
  apps.add(port);
  port.onDisconnect.addListener(() => { apps.delete(port); if (listeners.delete(port)) updateHearing(); });
  port.onMessage.addListener(async (message) => {
    if (message?.type === 'hear') {
      if (message.on === true) listeners.add(port); else listeners.delete(port);
      await updateHearing();
    }
    if (message?.type === 'disconnect') {
      await ready;
      const tab = capture?.tab;
      await stop('disconnected from the Alan app');
      if (tab !== undefined) await tellTab(tab, { type: 'alan:hide' });
    }
  });
  port.postMessage({ type: 'hello', bridge: chrome.runtime.getManifest().version, capabilities: CAPABILITIES });
  await reconcile();
  port.postMessage(await status());
});

// ── Overlays (Alan's room inside ChatGPT) ──────────────────────────────────────────────
// An overlay is an extension frame inside chatgpt.com. There, Chrome partitions BroadcastChannel by
// the top-level site, so the offscreen document's channel never reaches it (seen live on macOS).
// So levels reach overlays through this worker: each connects a port, and gets only the levels of
// the capture of its own tab.
const overlays = new Set();

chrome.runtime.onConnect.addListener((port) => {
  const { sender } = port;
  if (port.name !== 'alan-overlay' || sender?.id !== chrome.runtime.id || !sender.url?.startsWith(OVERLAY) || sender.tab?.id === undefined) {
    port.disconnect();
    return;
  }
  overlays.add(port);
  port.onDisconnect.addListener(() => overlays.delete(port));
});

const number = (x) => (Number.isFinite(x) ? x : 0);

new BroadcastChannel('alan-voice').addEventListener('message', ({ data }) => {
  if (data?.type === 'speech' && capture && data.session === capture.session && typeof data.wav === 'string') {
    for (const port of listeners) port.postMessage({ type: 'speech', wav: data.wav });
    return;
  }
  if (data?.type !== 'level' || !capture || data.session !== capture.session) return;
  const { level, at, delay } = data;
  const bands = data.bands && Object.fromEntries(['closed', 'open', 'front', 'hiss'].map((k) => [k, number(data.bands[k])]));
  for (const port of apps) port.postMessage({ type: 'level', level, at, delay, bands });
  for (const port of overlays) {
    if (port.sender.tab.id === capture.tab) port.postMessage({ type: 'level', session: capture.session, level, at, delay, bands });
  }
});
