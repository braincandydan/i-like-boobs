// Turns typed words into search filters: "korean thriller no horror under 100" -> Thriller, not Horror, Korean, under 100 min.

import { type Named, type SearchFilters, GENRES, SERVICES } from './searchFilters';

export const TOPICS: Named[] = [
  { id: 10051, name: 'Heist' }, { id: 4379, name: 'Time travel' }, { id: 10349, name: 'Survival' }, { id: 9748, name: 'Revenge' },
  { id: 12570, name: 'Whodunit' }, { id: 10714, name: 'Serial killer' }, { id: 10410, name: 'Conspiracy' }, { id: 470, name: 'Spy' },
  { id: 10391, name: 'Mafia' }, { id: 310, name: 'AI' }, { id: 4565, name: 'Dystopia' }, { id: 9882, name: 'Space' },
  { id: 9951, name: 'Alien' }, { id: 12377, name: 'Zombie' }, { id: 162846, name: 'Ghost' }, { id: 9715, name: 'Superhero' },
  { id: 9672, name: 'True story' }, { id: 10683, name: 'Coming of age' }, { id: 3133, name: 'Vampire' }, { id: 207317, name: 'Christmas' },
];

const LANGUAGES: Record<string, string> = {
  english: 'en', korean: 'ko', japanese: 'ja', french: 'fr', spanish: 'es', italian: 'it', german: 'de', chinese: 'zh', cantonese: 'cn',
  hindi: 'hi', swedish: 'sv', danish: 'da', norwegian: 'no', portuguese: 'pt', russian: 'ru', turkish: 'tr', polish: 'pl', thai: 'th',
};

type Draft = SearchFilters & { askServices?: boolean };
type Rule = (f: Draft, no: boolean) => void;

const RULES = new Map<string, Rule>();
const say = (phrases: string, rule: Rule) => phrases.split('|').forEach((p) => RULES.set(p, rule));

const genre = (id: string): Rule => (f, no) => {
  const [into, outOf] = no ? (['notGenres', 'genres'] as const) : (['genres', 'notGenres'] as const);
  f[outOf] = f[outOf].filter((g) => g !== id);
  if (!f[into].includes(id)) f[into] = [...f[into], id];
};
const topic = (t: Named): Rule => (f, no) => {
  const [into, outOf] = no ? (['notKeywords', 'keywords'] as const) : (['keywords', 'notKeywords'] as const);
  f[outOf] = f[outOf].filter((k) => k.id !== t.id);
  if (!f[into].some((k) => k.id === t.id)) f[into] = [...f[into], t];
};

const EXTRA_GENRE_WORDS: Record<string, string> = {
  horror: 'scary', comedy: 'funny|comedies', thriller: 'tense', romance: 'romantic', scifi: 'sci fi|scifi|science fiction',
  animation: 'cartoon|cartoons|animated', documentary: 'documentaries', mystery: 'mysteries',
};
GENRES.forEach((g) => {
  const name = g.label.toLowerCase().replace('-', ' ');
  say([name, `${name}s`, EXTRA_GENRE_WORDS[g.id]].filter(Boolean).join('|'), genre(g.id));
});
say('romcom|rom com|romcoms', (f, no) => ['romance', 'comedy'].forEach((g) => genre(g)(f, no)));
TOPICS.forEach((t) => {
  const name = t.name.toLowerCase();
  say(`${name}|${name}s`, topic(t));
});
Object.entries(LANGUAGES).forEach(([word, code]) => say(word, (f, no) => { if (!no) f.language = code; }));
SERVICES.forEach((s) => say(`${s.name.toLowerCase().replace('+', '')}|${s.key}`, (f, no) => {
  if (!no && !f.services.includes(s.key)) f.services = [...f.services, s.key];
}));
say('our services|our service|my services', (f) => { f.askServices = true; });
say('movie|movies|film|films', (f) => { f.type = 'movie'; });
say('show|shows|tv|series', (f) => { f.type = 'tv'; });
say('miniseries', (f) => { f.type = 'tv'; f.status = 'mini'; });
say('short|quick', (f) => { f.under = '90'; f.over = ''; });
say('long', (f) => { f.over = '120'; f.under = ''; });
say('good', (f) => { f.rating = '7'; });
say('great|best', (f) => { f.rating = '8'; });
say('new|recent', (f) => { f.from = String(new Date().getFullYear() - 1); f.to = ''; });
say('old', (f) => { f.from = ''; f.to = '1979'; });
say('hidden gem|hidden gems', (f) => { f.fame = 'cult'; });

const SKIP = new Set('a an the and with on by in from of for something some to that is about directed starring'.split(' '));
const NOT = new Set(['no', 'not', 'without', 'except']);

const words = (text: string) =>
  text.toLowerCase().replace(/[-\u2013]/g, ' ').replace(/</g, ' under ').replace(/[^\p{L}\p{N}+' ]/gu, ' ').split(/\s+/).filter(Boolean);

export interface Reading {
  filters: SearchFilters;
  used: boolean; // at least one word became a filter
  left: string; // words that did not
  askServices: boolean; // "our services" was typed
}

export function readWords(text: string, base: SearchFilters): Reading {
  const f: Draft = { ...base };
  const w = words(text);
  const left: string[] = [];
  let used = false;
  let no = false;
  for (let i = 0; i < w.length;) {
    if (NOT.has(w[i]) && i < w.length - 1) { no = true; i++; continue; }
    const rest = w.slice(i).join(' ');

    const time = rest.match(/^(under|below|less than|over|more than) (\d+) ?(hours?|h|minutes?|mins?|m)?\b/);
    const minutes = time ? Number(time[2]) * (time[3]?.startsWith('h') ? 60 : 1) : 0;
    if (time && minutes >= 20) {
      const isOver = /^(over|more)/.test(time[1]);
      f.over = isOver ? String(minutes) : '';
      f.under = isOver ? '' : String(minutes);
      i += words(time[0]).length; used = true; no = false; continue;
    }
    const since = rest.match(/^(since|after|before) ((?:19|20)\d\d)\b/);
    if (since) {
      if (since[1] === 'before') f.to = String(Number(since[2]) - 1);
      else f.from = String(Number(since[2]) + (since[1] === 'after' ? 1 : 0));
      i += 2; used = true; continue;
    }
    const decade = w[i].match(/^(19|20)?(\d0)s$/);
    if (decade) {
      const year = Number(`${decade[1] || (Number(decade[2]) < 30 ? '20' : '19')}${decade[2]}`);
      f.from = String(year); f.to = String(year + 9);
      i++; used = true; continue;
    }
    const rating = w[i].match(/^([5-9])\+$/);
    if (rating) { f.rating = rating[1]; i++; used = true; continue; }
    if (w[i] === 'or' && f.genres.length) { f.genreMatch = 'any'; i++; continue; }

    let size = Math.min(4, w.length - i);
    while (size && !RULES.has(w.slice(i, i + size).join(' '))) size--;
    if (size) {
      RULES.get(w.slice(i, i + size).join(' '))!(f, no);
      i += size; used = true; no = false; continue;
    }
    if (SKIP.has(w[i])) { i++; continue; }
    left.push(w[i]);
    no = false;
    i++;
  }
  const { askServices = false, ...filters } = f;
  return { filters, used, left: left.join(' '), askServices };
}
