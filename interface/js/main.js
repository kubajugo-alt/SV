import defaults from './config.js';
import { isDark } from './store.js';
import { configureVoice } from './speech.js';
import { startHome } from './home.js';
import { startAgenda } from './agenda.js';
import { startAvatar } from './avatar.js';
import { startMusic } from './music.js';
import { startUI, boot } from './ui.js';
import { signIn, startHousehold } from './login.js';
import { startProposals } from './proposals.js';
import { startBackups } from './backups.js';
import { startFeed } from './feed.js';
import { startHelp } from './help.js';
import { startTV } from './tv.js';
import { startDemo } from './feeds/demo.js';
import { startSolo } from './feeds/solo.js';
import { startEyes } from './eyes.js';
import { store } from './store.js';
import { startHA } from './feeds/ha.js';
import { chooseEngine, configFor, startEngine } from './engines/index.js';

await signIn();     // in the cloud: the household's password first
const local = (await import('./config.local.js').catch(() => ({}))).default || {};
const params = new URLSearchParams(location.search);

const base = {
  ...defaults,
  ...local,
  ha: { ...defaults.ha, ...local.ha },
  entities: { ...defaults.entities, ...local.entities },
};
// Who holds the conversation: Alan's own mind (cloud or local) or ChatGPT Voice (engines/index.js).
const engineName = chooseEngine(base, params);
const config = configFor(engineName, base);
if (params.has('feed')) config.feed = params.get('feed');
if (params.has('boot')) config.boot = params.get('boot') !== '0';
// The Mac mini by the TV opens the page as ?handsfree=1&tv=http://127.0.0.1:8765 (scripts/mac-kiosk.sh).
if (params.has('handsfree')) config.handsfree = params.get('handsfree') !== '0';
if (params.has('tv')) config.tv = params.get('tv');
if (params.has('show')) config.show = params.get('show') !== '0';   // ChatGPT Mode: maps and pictures (illustrate.js)

configureVoice(config);
if (config.boot) await boot(config);

startUI(config);
const engine = await startEngine(engineName, config);
startHome(config);
startAgenda(config);
startAvatar(document.getElementById('entity'), () => isDark(config));
startMusic();
({ ha: startHA, demo: startDemo }[config.feed] || startSolo)(config);
startEyes(config);
startHousehold(config);
startProposals(config);
startBackups(config);
startFeed(config);
startHelp(config);
startTV(config);

// Keys that work everywhere (not while typing to him): S studio, P person.
store.set({ person: config.person });
if (engine.name === 'chatgpt') {
  // ChatGPT Mode: X ends the capture of ChatGPT's voice (the conversation itself goes on in ChatGPT).
  addEventListener('keydown', (e) => { if (e.code === 'KeyX' && !(e.target instanceof HTMLInputElement)) engine.disconnect?.(); });
}
addEventListener('keydown', (e) => {
  if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.metaKey || e.ctrlKey || e.altKey) return;
  const s = store.get();
  if (e.code === 'KeyS') store.set({ flat: s.flat === 'studio' ? 'normal' : 'studio' });   // black screen, silence
  if (e.code === 'KeyP') {
    const people = config.people || [config.person];
    store.set({ person: people[(people.indexOf(s.person) + 1) % people.length] });
  }
});
