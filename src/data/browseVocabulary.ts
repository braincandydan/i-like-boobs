// Browse vocabulary: vibes, "It's about" themes and "Not tonight" exclusions.
// Genre IDs are fixed TMDB IDs. Keyword names are resolved to TMDB keyword IDs
// at build time (resolveBrowseVocabulary), because keyword IDs can't be known offline
// and TMDB's user-added keyword tags vary in coverage.
//
// Movie genres: 28 Action, 12 Adventure, 16 Animation, 35 Comedy, 80 Crime, 99 Documentary,
// 18 Drama, 10751 Family, 14 Fantasy, 36 History, 27 Horror, 10402 Music, 9648 Mystery,
// 10749 Romance, 878 Sci-Fi, 53 Thriller, 10752 War, 37 Western
// TV genres: 10759 Action & Adventure, 16 Animation, 35 Comedy, 80 Crime, 99 Documentary,
// 18 Drama, 10751 Family, 10762 Kids, 9648 Mystery, 10763 News, 10764 Reality,
// 10765 Sci-Fi & Fantasy, 10766 Soap, 10767 Talk, 10768 War & Politics, 37 Western

import { fetchFromTMDB } from '../lib/tmdb';

export interface MediaRule {
  genres?: number[]; // any of these (OR)
  withoutGenres?: number[];
  keywords?: string[]; // any of these keyword names (OR); dropped if TMDB coverage is too thin
  runtimeGte?: number;
}

export interface Vibe {
  id: string;
  label: string;
  emoji: string;
  movie: MediaRule;
  tv: MediaRule;
}

export interface Theme {
  id: string;
  label: string;
  keywords: string[]; // synonyms, matched as any-of
}

export interface Exclusion {
  id: string;
  label: string;
  movie?: { genres?: number[]; keywords?: string[] };
  tv?: { genres?: number[]; keywords?: string[] };
}

export const VIBES: Vibe[] = [
  {
    id: 'cozy', label: 'Cozy & feel-good', emoji: '\u2615',
    movie: { genres: [35, 10751, 10749], withoutGenres: [27, 53, 80, 10752] },
    tv: { genres: [35, 10751], withoutGenres: [80, 9648, 10768] },
  },
  {
    id: 'funny', label: 'Laugh-out-loud', emoji: '\ud83d\ude02',
    movie: { genres: [35], withoutGenres: [27, 18] },
    tv: { genres: [35], withoutGenres: [18] },
  },
  {
    id: 'edge', label: 'Edge of your seat', emoji: '\ud83d\ude2c',
    movie: { genres: [53, 80, 9648] },
    tv: { genres: [80, 9648] },
  },
  {
    id: 'dark', label: 'Dark & twisty', emoji: '\ud83c\udf00',
    movie: { genres: [53, 80, 9648], keywords: ['twist ending', 'plot twist', 'psychological thriller', 'neo-noir'] },
    tv: { genres: [80, 9648, 18], keywords: ['twist ending', 'plot twist', 'psychological thriller', 'neo-noir'] },
  },
  {
    id: 'mind', label: 'Mind-bending', emoji: '\ud83e\udde0',
    movie: { genres: [878, 9648, 53], keywords: ['time loop', 'alternate reality', 'parallel world', 'simulation', 'dream', 'time travel'] },
    tv: { genres: [10765, 9648], keywords: ['time loop', 'alternate reality', 'parallel world', 'simulation', 'time travel'] },
  },
  {
    id: 'epic', label: 'Epic & sweeping', emoji: '\ud83c\udfd4\ufe0f',
    movie: { genres: [12, 36, 10752, 14], runtimeGte: 130 },
    tv: { genres: [10759, 10768, 10765], withoutGenres: [35] },
  },
  {
    id: 'cry', label: 'Have a good cry', emoji: '\ud83d\ude22',
    movie: { genres: [18], keywords: ['tragedy', 'grief', 'terminal illness', 'tearjerker', 'loss of loved one'] },
    tv: { genres: [18], keywords: ['tragedy', 'grief', 'terminal illness', 'loss of loved one'] },
  },
  {
    id: 'romantic', label: 'Romantic', emoji: '\u2764\ufe0f',
    movie: { genres: [10749] },
    tv: { genres: [18, 35], keywords: ['romance', 'love'] },
  },
  {
    id: 'scary', label: 'Scary', emoji: '\ud83d\udc7b',
    movie: { genres: [27] },
    tv: { genres: [10765, 9648, 18], keywords: ['horror', 'supernatural horror', 'haunted house'] },
  },
  {
    id: 'adrenaline', label: 'Adrenaline', emoji: '\ud83d\udca5',
    movie: { genres: [28] },
    tv: { genres: [10759] },
  },
  {
    id: 'thoughtful', label: 'Thought-provoking', emoji: '\ud83e\udd14',
    movie: { genres: [18, 99, 878], keywords: ['philosophy', 'social commentary', 'existentialism', 'moral dilemma'] },
    tv: { genres: [18, 99, 10765], keywords: ['philosophy', 'social commentary', 'existentialism', 'moral dilemma'] },
  },
  {
    id: 'weird', label: 'Weird & wonderful', emoji: '\ud83e\udd84',
    movie: { keywords: ['surrealism', 'absurdism', 'cult film', 'surreal'] },
    tv: { keywords: ['surrealism', 'absurdism', 'cult tv', 'surreal'] },
  },
];

export const THEMES: Theme[] = [
  { id: 'heist', label: 'Heist & con', keywords: ['heist', 'bank robbery', 'con artist', 'robbery'] },
  { id: 'time-travel', label: 'Time travel', keywords: ['time travel', 'time loop'] },
  { id: 'survival', label: 'Survival', keywords: ['survival'] },
  { id: 'revenge', label: 'Revenge', keywords: ['revenge'] },
  { id: 'whodunit', label: 'Whodunit', keywords: ['whodunit', 'murder mystery'] },
  { id: 'serial-killer', label: 'Serial killer', keywords: ['serial killer'] },
  { id: 'conspiracy', label: 'Conspiracy', keywords: ['conspiracy'] },
  { id: 'spy', label: 'Spies', keywords: ['spy', 'espionage'] },
  { id: 'mafia', label: 'Mob & gangsters', keywords: ['mafia', 'organized crime', 'gangster'] },
  { id: 'ai', label: 'AI & robots', keywords: ['artificial intelligence (a.i.)', 'artificial intelligence', 'robot', 'android'] },
  { id: 'dystopia', label: 'Dystopia', keywords: ['dystopia'] },
  { id: 'post-apocalyptic', label: 'Post-apocalyptic', keywords: ['post-apocalyptic future', 'post-apocalyptic', 'apocalypse'] },
  { id: 'space', label: 'Space', keywords: ['space', 'outer space', 'space travel', 'spacecraft'] },
  { id: 'aliens', label: 'Aliens', keywords: ['alien invasion', 'alien', 'extraterrestrial'] },
  { id: 'zombies', label: 'Zombies', keywords: ['zombie', 'zombie apocalypse'] },
  { id: 'haunted', label: 'Ghosts & hauntings', keywords: ['haunted house', 'ghost', 'haunting'] },
  { id: 'superhero', label: 'Superheroes', keywords: ['superhero'] },
  { id: 'courtroom', label: 'Courtroom', keywords: ['courtroom', 'courtroom drama', 'trial'] },
  { id: 'true-story', label: 'True story', keywords: ['based on true story', 'biography', 'based on a true story'] },
  { id: 'coming-of-age', label: 'Coming of age', keywords: ['coming of age'] },
  { id: 'high-school', label: 'High school', keywords: ['high school'] },
  { id: 'road-trip', label: 'Road trip', keywords: ['road trip', 'road movie'] },
  { id: 'small-town', label: 'Small town', keywords: ['small town'] },
  { id: 'friendship', label: 'Friendship', keywords: ['friendship', 'found family'] },
  { id: 'sports', label: 'Sports & underdogs', keywords: ['sports', 'underdog'] },
  { id: 'single-location', label: 'Single location', keywords: ['single location'] },
  { id: 'twist', label: 'Twist ending', keywords: ['twist ending', 'plot twist'] },
  { id: 'disaster', label: 'Disaster', keywords: ['disaster', 'natural disaster'] },
];

export const EXCLUSIONS: Exclusion[] = [
  { id: 'horror', label: 'Horror', movie: { genres: [27] }, tv: { keywords: ['horror'] } },
  { id: 'gore', label: 'Gore', movie: { keywords: ['gore', 'splatter', 'body horror'] }, tv: { keywords: ['gore', 'splatter', 'body horror'] } },
  { id: 'animation', label: 'Animation', movie: { genres: [16] }, tv: { genres: [16] } },
  { id: 'anime', label: 'Anime', movie: { keywords: ['anime'] }, tv: { keywords: ['anime'] } },
  { id: 'kids', label: 'Kids & family', movie: { genres: [10751] }, tv: { genres: [10762, 10751] } },
  { id: 'musicals', label: 'Musicals', movie: { genres: [10402], keywords: ['musical'] }, tv: { keywords: ['musical'] } },
  { id: 'war', label: 'War', movie: { genres: [10752] }, tv: { genres: [10768] } },
  { id: 'sad', label: 'Sad endings', movie: { keywords: ['tragedy', 'tearjerker'] }, tv: { keywords: ['tragedy'] } },
  { id: 'romance', label: 'Heavy romance', movie: { genres: [10749] }, tv: { keywords: ['romance'] } },
  { id: 'reality', label: 'Reality & talk', tv: { genres: [10764, 10767, 10763] } },
];

export const GENRE_NAMES: Record<number, string> = {
  28: 'Action', 12: 'Adventure', 16: 'Animation', 35: 'Comedy', 80: 'Crime', 99: 'Documentary',
  18: 'Drama', 10751: 'Family', 14: 'Fantasy', 36: 'History', 27: 'Horror', 10402: 'Music',
  9648: 'Mystery', 10749: 'Romance', 878: 'Sci-Fi', 10770: 'TV Movie', 53: 'Thriller',
  10752: 'War', 37: 'Western', 10759: 'Action & Adventure', 10762: 'Kids', 10763: 'News',
  10764: 'Reality', 10765: 'Sci-Fi & Fantasy', 10766: 'Soap', 10767: 'Talk', 10768: 'War & Politics',
};

/** Keyword IDs resolved at build time, keyed by keyword name (lower case). */
export interface BrowseVocabulary {
  keywords: Record<string, number>;
  themes: string[]; // theme IDs with enough TMDB coverage to be worth offering
}

export const EMPTY_VOCABULARY: BrowseVocabulary = { keywords: {}, themes: [] };

/** Resolve keyword names to IDs. Unknown names are simply left out. */
export function keywordIds(vocab: BrowseVocabulary, names: string[] = []): number[] {
  return Array.from(new Set(names.map((n) => vocab.keywords[n.toLowerCase()]).filter((id): id is number => !!id)));
}

const MIN_THEME_TITLES = 30;

export async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]);
    }
  }));
  return out;
}

/**
 * Build-time: look up every keyword name on TMDB (exact name match only, so a
 * near miss never sneaks in an unrelated tag) and keep themes that tag enough titles.
 * Returns an empty vocabulary if TMDB is unreachable; the UI then hides themes
 * and vibes fall back to their genres.
 */
export async function resolveBrowseVocabulary(): Promise<BrowseVocabulary> {
  const names = new Set<string>();
  VIBES.forEach((v) => [...(v.movie.keywords || []), ...(v.tv.keywords || [])].forEach((n) => names.add(n.toLowerCase())));
  THEMES.forEach((t) => t.keywords.forEach((n) => names.add(n.toLowerCase())));
  EXCLUSIONS.forEach((e) => [...(e.movie?.keywords || []), ...(e.tv?.keywords || [])].forEach((n) => names.add(n.toLowerCase())));

  const keywords: Record<string, number> = {};
  try {
    await mapLimit([...names], 8, async (name) => {
      try {
        const data = await fetchFromTMDB('/search/keyword', { query: name });
        const match = (data.results || []).find((k: any) => k.name?.toLowerCase() === name);
        if (match) keywords[name] = match.id;
      } catch {
        // leave this name unresolved
      }
    });
  } catch {
    return EMPTY_VOCABULARY;
  }

  const vocab: BrowseVocabulary = { keywords, themes: [] };
  const coverage = await mapLimit(THEMES, 8, async (theme) => {
    const ids = keywordIds(vocab, theme.keywords);
    if (ids.length === 0) return 0;
    try {
      const data = await fetchFromTMDB('/discover/movie', {
        with_keywords: ids.join('|'),
        'vote_count.gte': 50,
        include_adult: false,
      });
      return data.total_results || 0;
    } catch {
      return 0;
    }
  });
  vocab.themes = THEMES.filter((_, i) => coverage[i] >= MIN_THEME_TITLES).map((t) => t.id);
  return vocab;
}
