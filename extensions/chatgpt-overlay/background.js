// The extension's service worker: starts and stops capture of a ChatGPT tab's audio when the user
// clicks the extension icon (that click is the user gesture tabCapture requires), and shows or hides
// Alan over the page. It never reads the page, its requests or its storage.

const CHATGPT = /^https:\/\/(chatgpt\.com|chat\.openai\.com)\//;
const OFFSCREEN = 'offscreen.html';

async function capturingTab() {
  return (await chrome.storage.session.get('tab')).tab ?? null;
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
  const answer = await chrome.runtime.sendMessage({ target: 'offscreen', type: 'start', streamId });
  if (!answer?.ok) throw new Error(answer?.error || 'capture did not start');
  await chrome.storage.session.set({ tab: tab.id });
  await chrome.action.setBadgeText({ tabId: tab.id, text: 'ON' });
  await tellTab(tab.id, { type: 'alan:show' });
}

async function stop(reason = 'stopped') {
  const tab = await capturingTab();
  await chrome.storage.session.remove('tab');
  if (await chrome.offscreen.hasDocument()) await chrome.runtime.sendMessage({ target: 'offscreen', type: 'stop' }).catch(() => {});
  if (tab !== null) {
    await chrome.action.setBadgeText({ tabId: tab, text: '' }).catch(() => {});
    await chrome.tabs.sendMessage(tab, { type: 'alan:captured', on: false, reason }).catch(() => {});
  }
}

chrome.action.onClicked.addListener(async (tab) => {
  if (!CHATGPT.test(tab.url || '')) {
    await chrome.action.setBadgeText({ tabId: tab.id, text: '?' });
    return;                                         // only ChatGPT's own tab is ever captured
  }
  const current = await capturingTab();
  if (current === tab.id) { await stop('stopped by you'); await tellTab(tab.id, { type: 'alan:hide' }); return; }
  if (current !== null) await stop('moved to another tab');
  try {
    await start(tab);
  } catch (err) {
    await chrome.action.setBadgeText({ tabId: tab.id, text: '!' });
    await tellTab(tab.id, { type: 'alan:show' });
    await chrome.tabs.sendMessage(tab.id, { type: 'alan:captured', on: false, reason: String(err?.message || err) }).catch(() => {});
  }
});

chrome.commands.onCommand.addListener(async (command, tab) => {
  if (command === 'toggle-overlay' && tab?.id && CHATGPT.test(tab.url || '')) await tellTab(tab.id, { type: 'alan:toggle' });
});

chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (message?.type === 'alan:hello' && sender.tab) {
    // A ChatGPT page (re)loaded: is its audio still being captured?
    capturingTab().then((tab) => reply({ capturing: tab === sender.tab.id }));
    return true;
  }
  if (message?.type === 'alan:ended') { stop(message.reason || 'capture ended'); }
  return false;
});

chrome.tabs.onRemoved.addListener(async (tabId) => { if (tabId === await capturingTab()) await stop('tab closed'); });
chrome.tabs.onUpdated.addListener(async (tabId, change) => {
  if (change.url && tabId === await capturingTab() && !CHATGPT.test(change.url)) await stop('left ChatGPT');
});
