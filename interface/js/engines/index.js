// Who holds the conversation. Alan is one app: the same room, the same face, the same cards, home
// panel, timers and keys; what changes between engines is who listens, thinks and speaks.
//
//   original  the cloud app (Netlify): Claude + ElevenLabs, tools, telephone, WhatsApp. Paid.
//   local     serve.py on the Mac: local model and voice (see docs/chatgpt-overlay/CAPABILITY-MATRIX.md).
//   chatgpt   official ChatGPT Voice in Chrome holds the conversation; the Alan Bridge extension
//             passes only the loudness of its voice. No model or speech API is called by Alan.
//
// The choice is explicit: ?engine=chatgpt (or `engine` in config.local.js). Without it the page does
// what it always did, so nothing changes for the existing app. Choosing ChatGPT turns the paid
// paths off in the page (chat, microphone, voice, recorded thinking lines, speaking first); leaving
// it needs a reload without the parameter, never a silent fallback.

import { startChat } from '../chat.js';
import { startMic } from '../mic.js';
import { startInitiative } from '../initiative.js';

/** What each engine can actually tell or do. 'observed' = measured; 'unavailable' = not shown, never guessed. */
export const ENGINES = {
  original: {
    label: 'ALAN (CHMURA)',
    paid: true,
    capabilities: { conversation: 'own', speaking: 'observed', listening: 'observed', thinking: 'observed', interruption: 'observed', text: 'available', tools: 'available', initiative: 'available', phone: 'available' },
  },
  local: {
    label: 'ALAN (LOKALNIE)',
    paid: false,
    capabilities: { conversation: 'own', speaking: 'observed', listening: 'observed', thinking: 'observed', interruption: 'observed', text: 'available', tools: 'partial', initiative: 'available', phone: 'unavailable' },
  },
  chatgpt: {
    label: 'CHATGPT',
    paid: false,
    capabilities: { conversation: 'external', speaking: 'observed', listening: 'unavailable', thinking: 'unavailable', interruption: 'observed-as-silence', text: 'unavailable', tools: 'unavailable', initiative: 'unavailable', phone: 'unavailable' },
  },
};

/** The engine for this page: an explicit choice, else the app's own mind where the page is served from. */
export function chooseEngine(config, params = new URLSearchParams(location.search), host = location.hostname) {
  const asked = params.get('engine') || config.engine;
  if (asked && ENGINES[asked]) return asked;
  return config.cloud || /\.netlify\.app$/.test(host) ? 'original' : 'local';   // the cloud's config.local.js says cloud: true
}

/** Settings an engine needs on top of the page's config. Only ChatGPT changes anything. */
export function configFor(name, config) {
  if (name !== 'chatgpt') return config;
  return {
    ...config,
    engine: 'chatgpt',
    chat: '',              // no conversation with Alan's own model
    stt: '',               // no microphone of Alan's: ChatGPT has the microphone
    tts: '',               // no voice of Alan's: ChatGPT speaks
    fillers: false,
    handsfree: false,
    mouthSilently: false,  // a reminder appears as text; the mouth moves only for ChatGPT's real voice
  };
}

/** Starts the engine's part of the page; returns { name, capabilities, disconnect? }. */
export async function startEngine(name, config) {
  if (name === 'chatgpt') {
    const { startChatGPT } = await import('./chatgpt.js');
    return { name, ...ENGINES[name], ...startChatGPT(config) };
  }
  startMic(config, startChat(config));
  startInitiative(config);
  return { name, ...ENGINES[name] };
}
