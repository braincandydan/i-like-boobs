export type MediaType = 'movie' | 'tv';

// Vote count is the proxy for "how well-known" (TMDB can't filter on popularity).
// TV shows get far fewer votes, so TV thresholds are roughly a fifth.
export const FAME: Record<string, { label: string; hint: string; movie: [number, number?]; tv: [number, number?] }> = {
  undiscovered: { label: 'Undiscovered', hint: 'Few have seen it', movie: [20, 300], tv: [10, 60] },
  cult: { label: 'Cult', hint: 'A loyal following', movie: [300, 2000], tv: [60, 400] },
  known: { label: 'Known', hint: 'Widely seen', movie: [2000, 10000], tv: [400, 2000] },
  blockbuster: { label: 'Blockbuster', hint: 'Everyone\u2019s seen it', movie: [10000], tv: [2000] },
};
