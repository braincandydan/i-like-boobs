// Homepage browse filters: presets, TMDB param mapping and localStorage persistence.

import { type BrowseVocabulary, EXCLUSIONS, THEMES, VIBES, keywordIds } from '../data/browseVocabulary';

export type MediaType = 'movie' | 'tv';

export interface BrowseState {
  mediaType: MediaType;
  englishOnly: boolean;
  quality: string; // '' = any
  fame: string;
  era: string;
  length: string;
  vibe: string;
  themes: string[];
  exclude: string[];
  sort: SortMode;
}

export type SortMode = 'best' | 'hidden' | 'newest' | 'popular' | 'shuffle';

export const SORT_OPTIONS: { id: SortMode; label: string }[] = [
  { id: 'best', label: 'Best match' },
  { id: 'hidden', label: 'Hidden gems first' },
  { id: 'newest', label: 'Newest' },
  { id: 'popular', label: 'Most popular' },
  { id: 'shuffle', label: 'Shuffle' },
];

export interface Preset {
  id: string;
  label: string;
  hint: string;
}

export const DEFAULT_BROWSE_STATE: BrowseState = {
  mediaType: 'movie',
  englishOnly: true,
  quality: '',
  fame: '',
  era: '',
  length: '',
  vibe: '',
  themes: [],
  exclude: [],
  sort: 'best',
};

// Minimum vote counts keep a handful of votes from producing misleading averages
const QUALITY: Record<string, { label: string; hint: string; min: number }> = {
  decent: { label: 'Decent', hint: '6.0+', min: 6.0 },
  good: { label: 'Good', hint: '7.0+', min: 7.0 },
  great: { label: 'Great', hint: '7.8+', min: 7.8 },
};

// Vote count is the proxy for "how well-known" (TMDB can't filter on popularity).
// TV shows get far fewer votes, so TV thresholds are roughly a fifth.
export const FAME: Record<string, { label: string; hint: string; movie: [number, number?]; tv: [number, number?] }> = {
  undiscovered: { label: 'Undiscovered', hint: 'Few have seen it', movie: [20, 300], tv: [10, 60] },
  cult: { label: 'Cult', hint: 'A loyal following', movie: [300, 2000], tv: [60, 400] },
  known: { label: 'Known', hint: 'Widely seen', movie: [2000, 10000], tv: [400, 2000] },
  blockbuster: { label: 'Blockbuster', hint: 'Everyone\u2019s seen it', movie: [10000], tv: [2000] },
};

function eraRanges(): Record<string, { label: string; hint: string; gte?: string; lte?: string }> {
  const thisYear = new Date().getFullYear();
  return {
    new: { label: 'New', hint: `${thisYear - 1}+`, gte: `${thisYear - 1}-01-01` },
    '2010s': { label: '2010s', hint: '2010\u20132019', gte: '2010-01-01', lte: '2019-12-31' },
    '2000s': { label: '2000s', hint: '2000\u20132009', gte: '2000-01-01', lte: '2009-12-31' },
    '90s': { label: '90s', hint: '1990\u20131999', gte: '1990-01-01', lte: '1999-12-31' },
    '80s': { label: '80s', hint: '1980\u20131989', gte: '1980-01-01', lte: '1989-12-31' },
    classic: { label: 'Classic', hint: 'Before 1980', lte: '1979-12-31' },
  };
}

const LENGTH: Record<MediaType, Record<string, { label: string; hint: string; gte?: number; lte?: number }>> = {
  movie: {
    quick: { label: 'Quick', hint: 'Under 95 min', lte: 94 },
    standard: { label: 'Standard', hint: '95\u2013130 min', gte: 95, lte: 130 },
    long: { label: 'Long', hint: '130+ min', gte: 131 },
  },
  tv: {
    short: { label: '~30 min eps', hint: 'Under 40 min', lte: 39 },
    hour: { label: '~1 hr eps', hint: '40+ min', gte: 40 },
  },
};

const toPresets = (map: Record<string, { label: string; hint: string }>): Preset[] =>
  Object.entries(map).map(([id, v]) => ({ id, label: v.label, hint: v.hint }));

export const qualityPresets = (): Preset[] => toPresets(QUALITY);
export const famePresets = (): Preset[] => toPresets(FAME);
export const eraPresets = (): Preset[] => toPresets(eraRanges());
export const lengthPresets = (mediaType: MediaType): Preset[] => toPresets(LENGTH[mediaType]);

/** True when any filter differs from the defaults, i.e. the homepage should switch to browse mode. Sort alone doesn't count. */
export function isFiltered(state: BrowseState): boolean {
  return state.mediaType !== DEFAULT_BROWSE_STATE.mediaType
    || state.englishOnly !== DEFAULT_BROWSE_STATE.englishOnly
    || !!(state.quality || state.fame || state.era || state.length || state.vibe)
    || state.themes.length > 0
    || state.exclude.length > 0;
}

/** Exclusions that apply to the current media type (e.g. "Reality & talk" is TV-only). */
export function exclusionsFor(mediaType: MediaType) {
  return EXCLUSIONS.filter((e) => e[mediaType]);
}

/**
 * Convert the browse state to TMDB /discover params (without sort_by; ranking decides that).
 * `themeOverride` restricts the theme keywords to a single theme, used to query each theme separately.
 * `useVibeKeywords` is false when a vibe's keyword tags turned out too thin and we fall back to its genres.
 */
export function toDiscoverParams(
  state: BrowseState,
  vocab: BrowseVocabulary,
  { themeOverride, useVibeKeywords = true }: { themeOverride?: string; useVibeKeywords?: boolean } = {}
): Record<string, any> {
  const params: Record<string, any> = {};
  const isMovie = state.mediaType === 'movie';

  const vibe = VIBES.find((v) => v.id === state.vibe)?.[state.mediaType];
  if (vibe?.genres?.length) params.with_genres = vibe.genres.join('|');
  if (vibe?.runtimeGte) params['with_runtime.gte'] = vibe.runtimeGte;

  // Themes and vibe tags both live in with_keywords; TMDB can't mix AND/OR groups in one
  // param, so chosen themes take priority and the vibe then narrows by genre only.
  const themeIds = themeOverride ? [themeOverride] : state.themes;
  const themeKeywords = THEMES.filter((t) => themeIds.includes(t.id)).flatMap((t) => t.keywords);
  const withKeywords = themeKeywords.length
    ? keywordIds(vocab, themeKeywords)
    : useVibeKeywords ? keywordIds(vocab, vibe?.keywords) : [];
  if (withKeywords.length) params.with_keywords = withKeywords.join('|');

  const excluded = exclusionsFor(state.mediaType).filter((e) => state.exclude.includes(e.id)).map((e) => e[state.mediaType]!);
  const withoutGenres = [...(vibe?.withoutGenres || []), ...excluded.flatMap((e) => e.genres || [])];
  if (withoutGenres.length) params.without_genres = Array.from(new Set(withoutGenres)).join(',');
  const withoutKeywords = keywordIds(vocab, excluded.flatMap((e) => e.keywords || []));
  if (withoutKeywords.length) params.without_keywords = withoutKeywords.join(',');

  if (state.englishOnly) params.with_original_language = 'en';

  let minVotes = 0;
  let maxVotes: number | undefined;

  const quality = QUALITY[state.quality];
  if (quality) {
    params['vote_average.gte'] = quality.min;
    minVotes = isMovie ? 50 : 20;
  }

  const fame = FAME[state.fame];
  if (fame) {
    const [gte, lte] = isMovie ? fame.movie : fame.tv;
    minVotes = Math.max(minVotes, gte);
    maxVotes = lte;
  }
  if (minVotes) params['vote_count.gte'] = minVotes;
  if (maxVotes) params['vote_count.lte'] = maxVotes;

  const era = eraRanges()[state.era];
  if (era) {
    const field = isMovie ? 'primary_release_date' : 'first_air_date';
    if (era.gte) params[`${field}.gte`] = era.gte;
    if (era.lte) params[`${field}.lte`] = era.lte;
  }

  const length = LENGTH[state.mediaType][state.length];
  if (length) {
    if (length.gte) params['with_runtime.gte'] = Math.max(length.gte, params['with_runtime.gte'] || 0);
    if (length.lte) params['with_runtime.lte'] = length.lte;
  }

  return params;
}

const STORAGE_KEY = 'notflix.browse.v1';

/** Genre IDs this state excludes, so results can be double-checked client-side. */
export function excludedGenreIds(state: BrowseState): number[] {
  const vibe = VIBES.find((v) => v.id === state.vibe)?.[state.mediaType];
  return [
    ...(vibe?.withoutGenres || []),
    ...exclusionsFor(state.mediaType).filter((e) => state.exclude.includes(e.id)).flatMap((e) => e[state.mediaType]!.genres || []),
  ];
}

/** Load saved filters, dropping anything that no longer matches a known preset. */
export function loadBrowseState(): BrowseState {
  if (typeof localStorage === 'undefined') return { ...DEFAULT_BROWSE_STATE };
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_BROWSE_STATE };
    const saved = JSON.parse(raw);
    const mediaType: MediaType = saved.mediaType === 'tv' ? 'tv' : 'movie';
    const pick = (value: unknown, valid: Record<string, unknown>) =>
      typeof value === 'string' && value in valid ? value : '';
    return {
      mediaType,
      englishOnly: saved.englishOnly !== false,
      quality: pick(saved.quality, QUALITY),
      fame: pick(saved.fame, FAME),
      era: pick(saved.era, eraRanges()),
      length: pick(saved.length, LENGTH[mediaType]),
      vibe: VIBES.some((v) => v.id === saved.vibe) ? saved.vibe : '',
      themes: Array.isArray(saved.themes) ? saved.themes.filter((id: unknown) => THEMES.some((t) => t.id === id)) : [],
      exclude: Array.isArray(saved.exclude) ? saved.exclude.filter((id: unknown) => exclusionsFor(mediaType).some((e) => e.id === id)) : [],
      sort: SORT_OPTIONS.some((o) => o.id === saved.sort) ? saved.sort : 'best',
    };
  } catch {
    return { ...DEFAULT_BROWSE_STATE };
  }
}

export function saveBrowseState(state: BrowseState): void {
  try {
    if (isFiltered(state) || state.sort !== DEFAULT_BROWSE_STATE.sort) localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    else localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Storage unavailable (private mode etc.) - filters just won't be remembered
  }
}
