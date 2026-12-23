// Ranking helpers for the homepage lists.

export function median(values: number[]): number {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

/** Bayesian weighted rating: pulls ratings with few votes towards the pool's average. */
export function weightedRating(item: any, m: number, c: number): number {
  const v = item.vote_count || 0;
  const r = item.vote_average || 0;
  return (v / (v + m)) * r + (m / (v + m)) * c;
}

function franchiseKey(item: any): string {
  return String(item.title || item.name || '')
    .split(/[:\u2013\u2014]| - /)[0]
    .replace(/\s+(\d+|ii|iii|iv|v|vi|part\s+\w+)$/i, '')
    .trim()
    .toLowerCase();
}

/** Greedy re-order so the same franchise doesn't repeat within 6 slots and one genre doesn't dominate 3 in a row. */
export function diversify(items: any[]): any[] {
  const remaining = [...items];
  const out: any[] = [];
  while (remaining.length) {
    const recent = out.slice(-6);
    const lastTwoGenres = out.slice(-2).map((i) => i.genre_ids?.[0]);
    let index = remaining.findIndex((item) => {
      const key = franchiseKey(item);
      if (key && recent.some((r) => franchiseKey(r) === key)) return false;
      const genre = item.genre_ids?.[0];
      return !(lastTwoGenres.length === 2 && genre !== undefined && lastTwoGenres.every((g) => g === genre));
    });
    if (index === -1) index = 0;
    out.push(remaining.splice(index, 1)[0]);
  }
  return out;
}
