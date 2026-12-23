// Quick picks for the search page's Studio and TV network filters, checked against TMDB at build time.

import { fetchFromTMDB, searchCompanies } from '../lib/tmdb';
import type { Named } from '../lib/searchFilters';
import { mapLimit } from './browseVocabulary';

const STUDIO_NAMES = [
  'A24', 'Studio Ghibli', 'Pixar', 'Marvel Studios', 'Blumhouse Productions', 'Walt Disney Animation Studios',
  'DreamWorks Animation', 'Lucasfilm Ltd.', 'Searchlight Pictures', 'Focus Features', 'Working Title Films', 'Aardman',
];

// TMDB can't search networks by name, so these are IDs. Any whose name doesn't match on TMDB is dropped.
const NETWORKS: Named[] = [
  { id: 49, name: 'HBO' }, { id: 213, name: 'Netflix' }, { id: 174, name: 'AMC' }, { id: 88, name: 'FX' },
  { id: 4, name: 'BBC One' }, { id: 332, name: 'BBC Two' }, { id: 26, name: 'Channel 4' }, { id: 67, name: 'Showtime' },
  { id: 2552, name: 'Apple TV' }, { id: 1024, name: 'Prime Video' }, { id: 453, name: 'Hulu' }, { id: 2739, name: 'Disney+' },
  { id: 6, name: 'NBC' }, { id: 2, name: 'ABC' }, { id: 16, name: 'CBS' }, { id: 19, name: 'FOX' }, { id: 71, name: 'The CW' },
  { id: 80, name: 'Adult Swim' }, { id: 56, name: 'Cartoon Network' }, { id: 77, name: 'Syfy' },
];

export interface SearchVocabulary {
  studios: Named[];
  networks: Named[];
}

/** Find a studio by exact name. Duplicates are common on TMDB; the real one is normally the entry with a logo. */
export async function findStudio(name: string): Promise<Named | null> {
  const matches = (await searchCompanies(name)).filter((c) => c.name.toLowerCase() === name.toLowerCase());
  const pick = matches.find((c) => c.logo_path) || matches[0];
  return pick ? { id: pick.id, name: pick.name } : null;
}

export async function resolveSearchVocabulary(): Promise<SearchVocabulary> {
  const isNamed = (n: Named | null): n is Named => !!n;
  const [studios, networks] = await Promise.all([
    mapLimit(STUDIO_NAMES, 6, (name) => findStudio(name)),
    mapLimit(NETWORKS, 6, async (network) => {
      try {
        const { name } = await fetchFromTMDB(`/network/${network.id}`);
        return name?.toLowerCase().startsWith(network.name.toLowerCase()) ? { id: network.id, name } : null;
      } catch {
        return null;
      }
    }),
  ]);
  return { studios: studios.filter(isNamed), networks: networks.filter(isNamed) };
}
