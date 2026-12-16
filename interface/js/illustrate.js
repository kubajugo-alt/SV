// ChatGPT Mode: maps and pictures of what the conversation is about. Each phrase of the voice is
// turned into text by this page's own server (/hear, on this computer); the names in it (places,
// buildings, people: the capitalised words) are looked up in Polish Wikipedia, and a place with
// coordinates is shown on a map, anything else with a picture as a picture. Only the name goes to
// Wikipedia. It only shows things: nothing said is ever acted upon.
//
// A guess from the words, not ChatGPT's choice: it can show something nobody asked for, or miss
// something. Off unless the page is opened with ?show=1 (the Mac launcher does).

import { store } from './store.js';

// Capitalised words that are not names: sentence openers, people at home, polite words.
const NOT_NAMES = new Set(`a ale alan alana alanem alanie bo co czy cześć dobra dobrze dobry dzień dziękuję gdy hej hubert huberta hubercie
i jak jasne je jest jeśli kiedy kuba kubie kubo kuby może możesz mogę my na nie no o oczywiście ok okej on ona oni oto po pewnie
proszę super świetnie ta tak tam te ten to tu tutaj ty u w we wiesz więc witaj wy z za ze zgoda że chatgpt openai`.split(/\s+/));

/** Names in a stretch of text, longest first: runs of capitalised words that are not ordinary words. */
export function namesIn(text) {
  const names = [];
  for (const sentence of String(text).split(/[.!?…;:\n]+/)) {
    let run = [];
    const flush = () => { if (run.length) names.push(run.join(' ')); run = []; };
    for (const word of sentence.match(/[\p{L}][\p{L}\p{M}'’-]*/gu) || []) {
      const capital = /^\p{Lu}/u.test(word) && !NOT_NAMES.has(word.toLowerCase());
      if (capital && word.length > 2) run.push(word);
      else flush();
    }
    flush();
  }
  return [...new Set(names)].sort((a, b) => b.split(' ').length - a.split(' ').length);
}

const stem = (s) => s.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').slice(0, 4);

/** What to show for a name: a map line, a picture line, or null. `fetcher` for the tests. */
export async function lookUp(name, fetcher = fetch) {
  const url = `https://pl.wikipedia.org/w/api.php?${new URLSearchParams({
    action: 'query', format: 'json', origin: '*', generator: 'search', gsrsearch: name, gsrlimit: '1',
    prop: 'coordinates|pageimages|pageprops', piprop: 'thumbnail', pithumbsize: '800', ppprop: 'disambiguation',
  })}`;
  const res = await fetcher(url, { signal: AbortSignal.timeout(6000) });
  if (!res.ok) return null;
  const page = Object.values((await res.json())?.query?.pages ?? {})[0];
  // Polish words change their endings (Lizbona, w Lizbonie): the title must at least begin like the name.
  if (!page || page.pageprops?.disambiguation !== undefined || stem(page.title) !== stem(name)) return null;
  const at = page.coordinates?.[0];
  if (at && Number.isFinite(at.lat) && Number.isFinite(at.lon)) return `mapa na ekranie: ${page.title} @${at.lat.toFixed(5)},${at.lon.toFixed(5)}`;
  if (/^https:\/\/\S+$/.test(page.thumbnail?.source || '')) return `obraz na ekranie: ${page.title} ${page.thumbnail.source}`;
  return null;
}

/** Shows things from the conversation's phrases. */
export function illustrator({ fetcher = fetch, now = () => Date.now(), again = 120000 } = {}) {
  const shown = new Map();   // name (lowercase) -> when it was last shown
  let queue = Promise.resolve();
  async function heard(wavBase64) {
    const bytes = Uint8Array.from(atob(wavBase64), (c) => c.charCodeAt(0));
    const res = await fetcher('/hear', { method: 'POST', headers: { 'Content-Type': 'audio/wav' }, body: bytes });
    if (!res.ok) return;
    const { text = '' } = await res.json();
    for (const name of namesIn(text).slice(0, 2)) {
      const key = name.toLowerCase();
      if (now() - (shown.get(key) ?? -Infinity) < again) continue;
      const line = await lookUp(name, fetcher).catch(() => null);
      if (!line) continue;
      shown.set(key, now());
      store.set({ actions: [...store.get().actions, { ok: true, text: line }].slice(-3) });
      return;                                                      // one thing per phrase
    }
  }
  return {
    /** One phrase of the voice (base64 WAV); handled one after another, never two at once. */
    phrase(wavBase64) { queue = queue.then(() => heard(wavBase64)).catch(() => {}); return queue; },
  };
}
