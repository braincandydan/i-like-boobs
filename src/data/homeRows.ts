// Homepage rows. Each slot has a pool of ideas and shows a different one each day.
// A row is described as a mix of search filters, so "See all" opens the same mix on the search page.
// Titles are ranked by vote-adjusted rating, spread out by franchise and genre, and not repeated between rows.

import { fetchFromTMDB, searchActors, searchKeywords } from '../lib/tmdb';
import { diversify, median, weightedRating } from '../lib/browseRanking';
import { createFeed } from '../lib/searchEngine';
import { type Named, type PersonFilter, type Role, type SearchFilters, EMPTY_FILTERS, toQuery } from '../lib/searchFilters';
import type { MediaType } from '../lib/browseState';
import { findStudio } from './searchVocabulary';

export interface HomeRow {
  id: string;
  title: string;
  blurb: string;
  mediaType: MediaType;
  movies: any[];
  more?: string; // search page query string
}

interface Idea {
  title: string;
  blurb: string;
  mix: Partial<SearchFilters>;
  people?: [name: string, role: Role][]; // looked up by name
  studio?: string;
  topics?: string[];
  hidden?: boolean; // favour lesser-known titles
}

interface Slot {
  id: string;
  ideas: (year: number) => Idea[];
  complete?: boolean; // a filmography, so keep titles even if another row already shows them
}

const ROW_SIZE = 18;
const MIN_ROW = 5;

const duo = (director: string, actor: string): Idea => ({
  title: `${director} \u00d7 ${actor}`,
  blurb: 'The movies they made together',
  mix: { type: 'movie' },
  people: [[director, 'director'], [actor, 'actor']],
});
const director = (name: string, blurb: string): Idea => ({
  title: `Directed by ${name}`, blurb, mix: { type: 'movie' }, people: [[name, 'director']],
});
const studio = (name: string, title: string, blurb: string): Idea => ({ title, blurb, studio: name, mix: { type: 'movie', rating: '6' } });
const mash = (title: string, blurb: string, genres: string[], notGenres: string[] = []): Idea => ({
  title, blurb, mix: { type: 'movie', genres, notGenres, rating: '6' },
});
const country = (code: string, title: string, blurb: string): Idea => ({
  title, blurb, mix: { type: 'movie', country: code, rating: '7' },
});
const topic = (title: string, blurb: string, ...topics: string[]): Idea => ({ title, blurb, topics, mix: { type: 'movie', rating: '6' } });
const gems = (genre: string, title: string, blurb: string): Idea => ({
  title, blurb, hidden: true, mix: { type: 'movie', genres: [genre], fame: 'cult', rating: '7' },
});

export const SLOTS: Slot[] = [
  {
    id: 'duo', complete: true,
    ideas: () => [
      duo('Martin Scorsese', 'Robert De Niro'), duo('Christopher Nolan', 'Michael Caine'), duo('Wes Anderson', 'Bill Murray'),
      duo('Quentin Tarantino', 'Samuel L. Jackson'), duo('Tim Burton', 'Johnny Depp'), duo('Steven Spielberg', 'Tom Hanks'),
      duo('Akira Kurosawa', 'Toshir\u014d Mifune'), duo('Joel Coen', 'Frances McDormand'), duo('Sam Raimi', 'Bruce Campbell'),
      duo('Martin Scorsese', 'Leonardo DiCaprio'),
    ],
  },
  {
    id: 'mashup',
    ideas: () => [
      mash('Funny and frightening', 'Horror that gets laughs', ['horror', 'comedy']),
      mash('Love in strange worlds', 'Romance meets science fiction', ['romance', 'scifi']),
      mash('Crooks who crack jokes', 'Crime with a sense of humor', ['crime', 'comedy']),
      mash('Whodunits with magic', 'Mystery meets fantasy', ['mystery', 'fantasy']),
      mash('Love in wartime', 'Romance under fire', ['romance', 'war']),
      mash('Animation for grown-ups', 'Drawn, but not for the kids', ['animation', 'drama'], ['family']),
      mash('History that thrills', 'Real eras, real tension', ['history', 'thriller']),
      mash('Terror from the future', 'Science fiction meets horror', ['scifi', 'horror']),
    ],
  },
  {
    id: 'miniseries',
    ideas: () => [
      { title: 'Start Friday, finish Sunday', blurb: 'Miniseries that fit in a weekend', mix: { type: 'tv', status: 'mini', rating: '7' } },
      { title: 'No cliffhangers left', blurb: 'Great shows that are already finished', mix: { type: 'tv', status: 'ended', rating: '8', notGenres: ['reality', 'talk', 'news', 'kids'] } },
      { title: 'One more episode', blurb: 'Loved shows with episodes under 35 minutes', mix: { type: 'tv', length: 'short', rating: '8', notGenres: ['reality', 'talk', 'news', 'kids'] } },
    ],
  },
  {
    id: 'gems',
    ideas: () => [
      gems('scifi', 'Sci-fi you probably missed', 'Loved by the few who found it'),
      gems('thriller', 'Thrillers nobody told you about', 'Small audiences, big ratings'),
      gems('comedy', 'Comedies that slipped past', 'Funnier than their box office'),
      gems('horror', 'Horror for people who\u2019ve seen it all', 'Off the beaten path'),
      gems('adventure', 'Forgotten adventures', 'Worth the detour'),
      gems('romance', 'Quiet love stories', 'Small films, big feelings'),
      gems('mystery', 'Unsolved and underseen', 'Mysteries with a loyal following'),
    ],
  },
  {
    id: 'anniversary',
    ideas: (year) => [10, 20, 25, 30, 40, 50].map((age) => ({
      title: `Turning ${age} this year`,
      blurb: `The best of ${year - age}`,
      mix: { type: 'movie', from: String(year - age), to: String(year - age), rating: '7' },
    })),
  },
  {
    id: 'topic',
    ideas: () => [
      topic('Stuck in a loop', 'Same day, over and over', 'time loop'),
      topic('The perfect job', 'Heists, planned to the second', 'heist'),
      topic('Somebody in this room did it', 'Classic whodunits', 'whodunit'),
      topic('You won\u2019t see it coming', 'Don\u2019t read anything first', 'plot twist', 'twist ending'),
      topic('Against the wild', 'Survival stories', 'survival'),
      topic('Hit the road', 'Road trips worth taking', 'road trip', 'road movie'),
      topic('The machines are awake', 'Artificial minds', 'artificial intelligence (a.i.)', 'android'),
      topic('Growing up is hard', 'Coming-of-age stories', 'coming of age'),
    ],
  },
  {
    id: 'director', complete: true,
    ideas: () => [
      director('Denis Villeneuve', 'Vast, quiet and tense'), director('David Fincher', 'Precise and unsettling'),
      director('Hayao Miyazaki', 'Wonder in every frame'), director('Greta Gerwig', 'Warm, sharp and personal'),
      director('Stanley Kubrick', 'No two alike'), director('Alfred Hitchcock', 'The master of suspense'),
      director('Park Chan-wook', 'Gorgeous and merciless'), director('Kathryn Bigelow', 'Pressure from the first minute'),
      director('John Carpenter', 'Synths, shadows and dread'), director('Guillermo del Toro', 'Monsters with hearts'),
      director('Spike Lee', 'Loud, alive and pointed'), director('Bong Joon Ho', 'Genre, turned inside out'),
    ],
  },
  {
    id: 'short',
    ideas: () => [
      { title: 'Done in 90 minutes', blurb: 'Great movies that respect your bedtime', mix: { type: 'movie', length: 'short', rating: '7', notGenres: ['animation'] } },
      { title: 'Settle in', blurb: 'Long movies that earn every minute', mix: { type: 'movie', length: 'long', rating: '8' } },
    ],
  },
  {
    id: 'world',
    ideas: () => [
      country('KR', 'Tonight in Seoul', 'The best of South Korea'), country('FR', 'Tonight in Paris', 'The best of France'),
      country('JP', 'Tonight in Tokyo', 'The best of Japan'), country('IT', 'Tonight in Rome', 'The best of Italy'),
      country('MX', 'Tonight in Mexico City', 'The best of Mexico'), country('IN', 'Tonight in Mumbai', 'The best of India'),
      country('ES', 'Tonight in Madrid', 'The best of Spain'), country('DK', 'Tonight in Copenhagen', 'The best of Denmark'),
      country('HK', 'Tonight in Hong Kong', 'The best of Hong Kong'), country('GB', 'Tonight in London', 'The best of Britain'),
    ],
  },
  {
    id: 'studio', complete: true,
    ideas: () => [
      studio('A24', 'The A24 shelf', 'Bold, strange and often great'),
      studio('Studio Ghibli', 'Inside Studio Ghibli', 'Hand-drawn worlds to get lost in'),
      studio('LAIKA', 'Made by hand at Laika', 'Stop-motion with teeth'),
      studio('Blumhouse Productions', 'Blumhouse after dark', 'Small budgets, big scares'),
      studio('Pixar', 'The Pixar shelf', 'Bring tissues'),
      studio('Working Title Films', 'Very British, very good', 'From Working Title'),
    ],
  },
  {
    id: 'recent',
    ideas: (year) => [
      { title: 'New and actually good', blurb: 'Recent releases people rate highly', mix: { type: 'movie', from: String(year - 1), to: String(year), rating: '7' } },
      { title: 'New shows worth starting', blurb: 'Recent series people rate highly', mix: { type: 'tv', from: String(year - 1), to: String(year), rating: '7', notGenres: ['reality', 'talk', 'news'] } },
    ],
  },
];

/** The fields cards need. Keeps the homepage's built-in data small. */
export function slim(item: any) {
  const { id, title, name, overview = '', poster_path, backdrop_path, vote_average, vote_count, release_date, first_air_date, genre_ids, media_type } = item;
  return {
    id, title, name, poster_path, backdrop_path, vote_average, vote_count, release_date, first_air_date, genre_ids, media_type,
    overview: overview.length > 240 ? `${overview.slice(0, 237).trimEnd()}\u2026` : overview,
  };
}

/** Whole days since 1970 in UTC, so the build server and every visitor agree on "today". */
export const dayNumber = () => Math.floor(Date.now() / 86_400_000);

async function resolveMix(idea: Idea): Promise<SearchFilters | null> {
  const filters: SearchFilters = { ...EMPTY_FILTERS, ...idea.mix };
  const people = await Promise.all((idea.people || []).map(async ([name, role]): Promise<PersonFilter | null> => {
    const person = (await searchActors(name)).find((p) => p.name.toLowerCase() === name.toLowerCase());
    return person ? { id: person.id, name: person.name, role } : null;
  }));
  const found = idea.studio ? await findStudio(idea.studio) : null;
  const topics = await Promise.all((idea.topics || []).map(async (name) =>
    (await searchKeywords(name)).find((k) => k.name.toLowerCase() === name)));
  const keywords = topics.filter((k): k is Named => !!k);
  // Without its defining person, studio or topic the row would be something else entirely
  if (people.some((p) => !p) || (idea.studio && !found) || (idea.topics && !keywords.length)) return null;
  return { ...filters, people: people as PersonFilter[], studios: found ? [found] : [], keywords };
}

async function loadIdea(slot: Slot, idea: Idea, seen: Set<string>): Promise<HomeRow | null> {
  const filters = await resolveMix(idea);
  if (!filters) return null;
  // Well-known titles first gives a solid pool to re-rank; without that, rating order is mostly noise
  const feed = createFeed('', { ...filters, sort: idea.hidden ? 'rating' : 'votes' });
  let pool: any[] = [];
  for (let page = 0; page < 3; page++) {
    const batch = await feed.next();
    pool.push(...batch.items);
    if (batch.done) break;
  }
  const key = (i: any) => `${i.media_type}-${i.id}`;
  pool = pool.filter((i) => i.poster_path && i.overview?.trim() && i.vote_count >= 10 && (slot.complete || !seen.has(key(i))));
  if (pool.length < (slot.complete ? 3 : MIN_ROW)) return null;

  const m = Math.max(20, median(pool.map((i) => i.vote_count)));
  const c = pool.reduce((sum, i) => sum + i.vote_average, 0) / pool.length;
  const score = (i: any) => weightedRating(i, idea.hidden ? 50 : m, c) - (idea.hidden ? 0.3 * Math.log10(i.vote_count + 1) : 0);
  const movies = diversify(pool.sort((a, b) => score(b) - score(a))).slice(0, ROW_SIZE).map(slim);
  movies.forEach((i) => seen.add(key(i)));
  return {
    id: `row-${slot.id}`, title: idea.title, blurb: idea.blurb, movies,
    mediaType: filters.type === 'tv' ? 'tv' : 'movie',
    more: toQuery(filters).toString(),
  };
}

/** Load a slot's row for a given day. If that day's idea comes up short, try the next couple. */
export async function loadSlot(slot: Slot, day: number, seen: Set<string>): Promise<HomeRow | null> {
  const ideas = slot.ideas(new Date(day * 86_400_000).getUTCFullYear());
  // Offset each slot so they don't all return to their first idea together
  const start = day + SLOTS.indexOf(slot) * 3;
  for (let i = 0; i < Math.min(3, ideas.length); i++) {
    try {
      const row = await loadIdea(slot, ideas[(start + i) % ideas.length], seen);
      if (row) return row;
    } catch (error) {
      console.error(`Error loading homepage row ${slot.id}:`, error);
    }
  }
  return null;
}

/** Titles recommended by several of the visitor's saved titles come first. */
export async function loadWatchlistRow(saved: { movieId: number; mediaType: MediaType; title: string }[]): Promise<HomeRow | null> {
  const seeds = saved.slice(-6).reverse();
  if (!seeds.length) return null;
  const lists = await Promise.all(seeds.map((s) =>
    fetchFromTMDB(`/${s.mediaType}/${s.movieId}/recommendations`)
      .then((d) => (d.results || []).map((r: any) => ({ ...r, media_type: r.media_type || s.mediaType })))
      .catch(() => [])));
  const have = new Set(saved.map((s) => `${s.mediaType}-${s.movieId}`));
  const hits = new Map<string, { item: any; score: number }>();
  lists.forEach((list) => list.forEach((item: any, i: number) => {
    const key = `${item.media_type}-${item.id}`;
    if (have.has(key) || !item.poster_path) return;
    const entry = hits.get(key) || { item, score: weightedRating(item, 300, 6.5) / 10 };
    entry.score += 1 - i / 40; // one per recommending title, a little less further down its list
    hits.set(key, entry);
  }));
  const movies = diversify([...hits.values()].sort((a, b) => b.score - a.score).map((h) => h.item)).slice(0, ROW_SIZE).map(slim);
  if (movies.length < MIN_ROW) return null;
  const names = seeds.slice(0, 2).map((s) => s.title);
  return {
    id: 'row-watchlist', title: 'Because of your watchlist',
    blurb: `Picked from ${names.join(' and ')}${seeds.length > 2 ? ' and more' : ''}`,
    mediaType: 'movie', movies,
  };
}
