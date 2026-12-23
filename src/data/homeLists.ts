// The homepage lists. Each kind has its own layout (see HomeLists.tsx) and its contents change daily.
// Every list is a mix of search filters, so "See all" opens the same mix. English-language titles only.

import { fetchFromTMDB, searchActors } from '../lib/tmdb';
import { diversify, median, weightedRating } from '../lib/browseRanking';
import { createFeed } from '../lib/searchEngine';
import { type SearchFilters, EMPTY_FILTERS, toQuery } from '../lib/searchFilters';
import type { MediaType } from '../lib/browseState';
import { mapLimit } from './browseVocabulary';

export interface HomeList {
  kind: 'stills' | 'short' | 'director' | 'rank' | 'decades';
  title: string;
  more: string; // query string for "See all"
  total: number | null;
  items: any[];
}

/** Whole days since 1970 in UTC, so the build server and every visitor agree on "today". */
export const dayNumber = () => Math.floor(Date.now() / 86_400_000);

type Mix = Partial<SearchFilters>;

const DIRECTORS = [
  'Denis Villeneuve', 'David Fincher', 'Christopher Nolan', 'Greta Gerwig', 'Stanley Kubrick', 'Alfred Hitchcock', 'Kathryn Bigelow',
  'John Carpenter', 'Guillermo del Toro', 'Spike Lee', 'Quentin Tarantino', 'Steven Spielberg', 'Wes Anderson', 'Ridley Scott',
];
const MOVIE_RANKS: [string, Mix][] = [
  ['Thrillers, best first', { genres: ['thriller'], notGenres: ['horror'] }],
  ['Comedies, best first', { genres: ['comedy'], notGenres: ['animation'] }],
  ['Crime movies, best first', { genres: ['crime'] }],
  ['Sci-fi, best first', { genres: ['scifi'] }],
  ['Mysteries, best first', { genres: ['mystery'] }],
  ['Westerns, best first', { genres: ['western'] }],
];
const MOVIE_DECADES: [string, string][] = [
  ['One good scare from each decade', 'horror'], ['One good laugh from each decade', 'comedy'],
  ['One strange future from each decade', 'scifi'], ['One great crime story from each decade', 'crime'],
];
const NOT_SERIES = ['reality', 'talk', 'news', 'kids', 'soap'];
const SHOW_RANKS: [string, Mix][] = [
  ['Funny shows, best first', { genres: ['comedy'], notGenres: NOT_SERIES }],
  ['Crime shows, best first', { genres: ['crime'], notGenres: NOT_SERIES }],
  ['Mystery shows, best first', { genres: ['mystery'], notGenres: NOT_SERIES }],
];

const today = <T>(items: T[], day: number): T => items[day % items.length];

/** The same shuffle for everyone on a given day. */
function shuffleForDay<T>(items: T[], day: number): T[] {
  const a = [...items];
  let seed = day * 2654435761 >>> 0;
  for (let i = a.length - 1; i > 0; i--) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const j = seed % (i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Only what the lists show. Keeps the data built into the homepage small. */
function slim(item: any, type: MediaType) {
  const overview: string = item.overview || '';
  return {
    id: item.id, type, title: item.title || item.name, year: (item.release_date || item.first_air_date || '').slice(0, 4),
    poster_path: item.poster_path, backdrop_path: item.backdrop_path, rating: item.vote_average, runtime: 0,
    overview: overview.length > 200 ? `${overview.slice(0, 197).trimEnd()}\u2026` : overview,
  };
}

export async function loadHomeLists(type: MediaType, day: number): Promise<HomeList[]> {
  const seen = new Set<number>();

  const pool = async (mix: Mix, pages: number) => {
    const filters: SearchFilters = { ...EMPTY_FILTERS, type, language: 'en', ...mix };
    const feed = createFeed('', { ...filters, sort: 'votes' });
    const items: any[] = [];
    let total: number | null = null;
    for (let page = 0; page < pages; page++) {
      const batch = await feed.next();
      items.push(...batch.items);
      total = batch.total;
      if (batch.done) break;
    }
    return { items: items.filter((i) => i.poster_path && i.backdrop_path && i.overview?.trim() && i.vote_count >= 50), total, more: toQuery(filters).toString() };
  };
  const take = (items: any[], count: number) => {
    const chosen = items.filter((i) => !seen.has(i.id)).slice(0, count);
    chosen.forEach((i) => seen.add(i.id));
    return chosen.map((i) => slim(i, type));
  };
  const addRuntimes = (items: any[]) => mapLimit(items, 6, async (item) => {
    const details = await fetchFromTMDB(`/${type}/${item.id}`).catch(() => null);
    return { ...item, runtime: details?.runtime || 0 };
  });

  const stills = async (title: string, mix: Mix): Promise<HomeList> => {
    const { items, ...rest } = await pool(mix, 4);
    // Leaves out short films. TV details have no runtime, so shows all stay.
    const some = await addRuntimes(take(diversify(shuffleForDay(items, day)), 8));
    return { kind: 'stills', title, ...rest, items: some.filter((i) => type === 'tv' || i.runtime >= 40).slice(0, 5) };
  };
  const short = async (): Promise<HomeList> => {
    const { items, ...rest } = await pool({ under: '100', rating: '7' }, 4);
    // TMDB matches any cut of a movie, so check the runtime it shows
    const some = await addRuntimes(take(diversify(shuffleForDay(items, day)), 14));
    return { kind: 'short', title: 'Good, and over in under 100 minutes', ...rest, items: some.filter((i) => i.runtime && i.runtime < 100).slice(0, 8) };
  };
  const director = async (): Promise<HomeList | null> => {
    const name = today(DIRECTORS, day);
    const person = (await searchActors(name)).find((p) => p.name === name);
    if (!person) return null;
    const { items, ...rest } = await pool({ people: [{ id: person.id, name, role: 'director' }] }, 1);
    return { kind: 'director', title: `${name} directs`, ...rest, items: items.slice(0, 5).map((i) => slim(i, type)) };
  };
  const rank = async ([title, mix]: [string, Mix]): Promise<HomeList> => {
    const { items, more } = await pool(mix, 3);
    const { total } = await createFeed('', { ...EMPTY_FILTERS, type, language: 'en', ...mix, sort: 'rating' }).next(); // counts what "See all" opens
    const m = median(items.map((i) => i.vote_count));
    const mean = items.reduce((sum, i) => sum + i.vote_average, 0) / (items.length || 1);
    const best = [...items].sort((a, b) => weightedRating(b, m, mean) - weightedRating(a, m, mean));
    const top = best.slice(0, 6).map((i) => slim(i, type));
    return { kind: 'rank', title, total, more: `${more}&sort=rating`, items: type === 'movie' ? await addRuntimes(top) : top };
  };
  const decades = async (title: string, mix: Mix): Promise<HomeList> => {
    const start = Math.floor(new Date(day * 86_400_000).getUTCFullYear() / 10) * 10;
    const picks = await mapLimit([5, 4, 3, 2, 1, 0].map((n) => start - n * 10), 6, async (decade) => {
      const { items } = await pool({ ...mix, from: String(decade), to: String(decade + 9) }, 1);
      return { decade, item: shuffleForDay(items.slice(0, 10), day + decade).find((i) => !seen.has(i.id)) };
    });
    const items = picks.filter((p) => p.item).map((p) => ({ ...slim(p.item, type), decade: `${p.decade}s` }));
    return { kind: 'decades', title, total: null, more: toQuery({ ...EMPTY_FILTERS, type, language: 'en', ...mix }).toString(), items };
  };

  // One after another, so a title is not repeated further down the page
  const steps: (() => Promise<HomeList | null>)[] = type === 'movie'
    ? [
      () => stills('Hidden gems you probably missed', { fame: 'cult', rating: '7' }),
      short,
      director,
      () => rank(today(MOVIE_RANKS, day)),
      () => { const [title, genre] = today(MOVIE_DECADES, day); return decades(title, { genres: [genre] }); },
    ]
    : [
      () => stills('Start Friday, finish Sunday', { status: 'mini', rating: '7' }),
      () => rank(today(SHOW_RANKS, day)),
      () => decades('One great show from each decade', { rating: '7', notGenres: NOT_SERIES }),
    ];
  const lists: HomeList[] = [];
  for (const step of steps) {
    try {
      const list = await step();
      if (list && list.items.length >= 4) lists.push(list);
    } catch (error) {
      console.error('Error loading a homepage list:', error);
    }
  }
  return lists;
}
