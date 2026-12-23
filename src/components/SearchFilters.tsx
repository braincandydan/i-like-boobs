import { type ReactNode, useEffect, useId, useState } from 'react';
import { fetchFromTMDB, fetchLanguages, fetchRegions, getImageUrl, searchActors, searchCompanies, searchKeywords } from '../lib/tmdb';
import { FAME } from '../lib/browseState';
import type { SearchVocabulary } from '../data/searchVocabulary';
import {
  type Match, type Named, type Role, type SearchFilters as Filters,
  ACCESS, CERTS, DECADES, GENRES, LENGTHS, RATINGS, ROLES, SERVICES, STATUSES, roleForDepartment,
} from '../lib/searchFilters';

const chip = 'px-3 py-1.5 lg:px-2.5 lg:py-1 rounded-full text-sm lg:text-xs border transition-colors';
const chipOff = 'border-gray-600 text-gray-300 hover:border-gray-300 hover:text-white';
const chipOn = 'bg-netflix-red border-netflix-red text-white';
const chipNot = 'bg-gray-800 border-gray-500 text-gray-300 line-through decoration-netflix-red decoration-2';
const field = 'w-full bg-netflix-black border border-gray-600 rounded-lg px-3 py-2 text-sm text-white placeholder-gray-500 focus:outline-none focus:border-gray-300';

function Group({ title, summary, open: startOpen = false, children }: { title: string; summary?: string; open?: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(startOpen);
  const id = useId();
  return (
    <section className="border-b border-gray-800 py-3">
      <button type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)} className="w-full flex items-center gap-2 text-left py-1">
        <span className="text-white font-semibold text-sm shrink-0">{title}</span>
        {summary && <span className="text-gray-400 text-xs truncate">{summary}</span>}
        <i className={`fas fa-chevron-down ml-auto text-xs text-gray-500 transition-transform ${open ? 'rotate-180' : ''}`}></i>
      </button>
      {open && <div id={id} className="pt-3 space-y-3">{children}</div>}
    </section>
  );
}

function Chip({ on, not, title, onClick, children }: { on?: boolean; not?: boolean; title?: string; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" aria-pressed={!!(on || not)} title={title} onClick={onClick} className={`${chip} ${not ? chipNot : on ? chipOn : chipOff}`}>
      {children}
    </button>
  );
}

function MatchToggle({ value, onChange }: { value: Match; onChange: (m: Match) => void }) {
  return (
    <div className="flex items-center gap-2 text-xs text-gray-400" role="group" aria-label="How to combine these">
      Match
      {(['all', 'any'] as const).map((m) => (
        <button key={m} type="button" aria-pressed={value === m} onClick={() => onChange(m)}
          className={`px-2 py-1 rounded ${value === m ? 'bg-gray-700 text-white' : 'hover:text-white'}`}>
          {m === 'all' ? 'all of them' : 'any of them'}
        </button>
      ))}
    </div>
  );
}

/** Type-to-find box. `search` returns options; choosing one clears the box. */
function Lookup<T extends { id: number; name: string }>({ placeholder, search, onPick, detail, image }: {
  placeholder: string;
  search: (q: string) => Promise<T[]>;
  onPick: (item: T) => void;
  detail?: (item: T) => string | undefined;
  image?: (item: T) => string | undefined;
}) {
  const [q, setQ] = useState('');
  const [options, setOptions] = useState<T[] | null>(null);

  useEffect(() => {
    if (!q.trim()) { setOptions(null); return; }
    let current = true;
    const timer = setTimeout(async () => {
      const found = await search(q);
      if (current) setOptions(found.slice(0, 8));
    }, 250);
    return () => { current = false; clearTimeout(timer); };
  }, [q]); // eslint-disable-line react-hooks/exhaustive-deps

  const pick = (item: T) => { onPick(item); setQ(''); };
  return (
    <div>
      <input
        type="search" value={q} placeholder={placeholder} aria-label={placeholder} className={field}
        onChange={(e) => setQ(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter' && options?.[0]) { e.preventDefault(); pick(options[0]); } }}
      />
      {options && (
        <ul className="mt-1 bg-netflix-black border border-gray-700 rounded-lg overflow-hidden">
          {options.map((item) => (
            <li key={item.id}>
              <button type="button" onClick={() => pick(item)} className="w-full flex items-center gap-2 px-3 py-2 text-left text-sm text-gray-200 hover:bg-gray-800">
                {image && (image(item)
                  ? <img src={getImageUrl(image(item)!, 'w92')} alt="" className="w-7 h-7 rounded-full object-cover shrink-0" />
                  : <span className="w-7 h-7 rounded-full bg-gray-700 shrink-0" />)}
                <span className="truncate">{item.name}</span>
                {detail?.(item) && <span className="ml-auto text-xs text-gray-500 shrink-0">{detail(item)}</span>}
              </button>
            </li>
          ))}
          {!options.length && <li className="px-3 py-2 text-sm text-gray-500">Nothing called "{q.trim()}"</li>}
        </ul>
      )}
    </div>
  );
}

const toggle = (items: string[], id: string) => (items.includes(id) ? items.filter((x) => x !== id) : [...items, id]);
const toggleNamed = (items: Named[], item: Named) =>
  items.some((x) => x.id === item.id) ? items.filter((x) => x.id !== item.id) : [...items, { id: item.id, name: item.name }];
/** Quick picks plus anything chosen that isn't one of them */
const withChosen = (picks: Named[], chosen: Named[]) => [...picks, ...chosen.filter((c) => !picks.some((p) => p.id === c.id))];

type Region = { code: string; name: string };

export default function SearchFilters({ filters: f, vocabulary, onChange, serviceNames, services, }: {
  filters: Filters;
  vocabulary: SearchVocabulary;
  onChange: (patch: Partial<Filters>) => void;
  services: Named[]; // every service TMDB knows in the US
  serviceNames: Record<string, string>;
}) {
  const [languages, setLanguages] = useState<Region[]>([]);
  const [countries, setCountries] = useState<Region[]>([]);
  useEffect(() => {
    const byName = (a: Region, b: Region) => a.name.localeCompare(b.name);
    fetchLanguages().then((l) => setLanguages(l.map((x) => ({ code: x.iso_639_1, name: x.english_name })).sort(byName)));
    fetchRegions().then((r) => setCountries(r.map((x) => ({ code: x.iso_3166_1, name: x.english_name })).sort(byName)));
  }, []);

  const names = (items: Named[]) => items.map((i) => i.name).join(', ');
  const genreChoices = GENRES.filter((g) => f.type === 'all' || g[f.type] || f.genres.includes(g.id) || f.notGenres.includes(g.id));

  // Genres and topics cycle: off -> include -> leave out -> off
  const cycleGenre = (id: string) => {
    if (f.genres.includes(id)) onChange({ genres: toggle(f.genres, id), notGenres: [...f.notGenres, id] });
    else if (f.notGenres.includes(id)) onChange({ notGenres: toggle(f.notGenres, id) });
    else onChange({ genres: [...f.genres, id] });
  };
  const cycleKeyword = (k: Named) => {
    if (f.keywords.some((x) => x.id === k.id)) onChange({ keywords: toggleNamed(f.keywords, k), notKeywords: [...f.notKeywords, k] });
    else onChange({ notKeywords: toggleNamed(f.notKeywords, k) });
  };
  const single = (key: 'rating' | 'fame' | 'length' | 'cert' | 'status' | 'access', id: string, label: string, title?: string) => (
    <Chip key={id} on={f[key] === id} title={title} onClick={() => onChange({ [key]: f[key] === id ? '' : id })}>{label}</Chip>
  );
  const otherServices = f.services.filter((k) => !SERVICES.some((s) => s.key === k));
  const isDecade = (d: number) => f.from === String(d) && f.to === String(d + 9);

  return (
    <div>
      <Group title="Genre" open summary={f.genres.length + f.notGenres.length ? `${f.genres.length + f.notGenres.length} chosen` : ''}>
        <p className="text-xs text-gray-500">Click once to include, twice to leave out.</p>
        <div className="flex flex-wrap gap-2">
          {genreChoices.map((g) => (
            <Chip key={g.id} on={f.genres.includes(g.id)} not={f.notGenres.includes(g.id)} onClick={() => cycleGenre(g.id)}>{g.label}</Chip>
          ))}
        </div>
        {f.genres.length > 1 && <MatchToggle value={f.genreMatch} onChange={(genreMatch) => onChange({ genreMatch })} />}
      </Group>

      <Group title="Streaming on" open summary={f.services.length ? `${f.services.length} chosen` : ''}>
        <div className="flex flex-wrap gap-2">
          {SERVICES.map((s) => (
            <Chip key={s.key} on={f.services.includes(s.key)} onClick={() => onChange({ services: toggle(f.services, s.key) })}>{s.name}</Chip>
          ))}
          {otherServices.map((k) => (
            <Chip key={k} on onClick={() => onChange({ services: toggle(f.services, k) })}>{serviceNames[k] || `Service ${k}`}</Chip>
          ))}
        </div>
        <Lookup
          placeholder="Find another service"
          search={async (q) => services.filter((s) => s.name.toLowerCase().includes(q.trim().toLowerCase()))}
          onPick={(s) => {
            const key = SERVICES.find((x) => x.ids.includes(s.id))?.key || String(s.id);
            if (!f.services.includes(key)) onChange({ services: [...f.services, key] });
          }}
        />
        <div className="flex flex-wrap gap-2">
          {Object.entries(ACCESS).map(([id, a]) => single('access', id, a.label))}
        </div>
      </Group>

      <Group title="People" open summary={names(f.people)}>
        <Lookup
          placeholder="Actor, director or writer"
          search={searchActors}
          image={(p) => p.profile_path}
          detail={(p) => p.known_for_department}
          onPick={(p) => {
            if (!f.people.some((x) => x.id === p.id)) {
              onChange({ people: [...f.people, { id: p.id, name: p.name, role: roleForDepartment(p.known_for_department) }] });
            }
          }}
        />
        {f.people.map((p, i) => (
          <div key={`${p.id}-${i}`} className="flex items-center gap-2">
            <span className="text-sm text-white truncate flex-1">{p.name}</span>
            <select
              aria-label={`${p.name}'s role`} value={p.role}
              onChange={(e) => onChange({ people: f.people.map((x, j) => (j === i ? { ...x, role: e.target.value as Role } : x)) })}
              className="bg-netflix-black border border-gray-600 rounded px-2 py-1 text-xs text-white"
            >
              {Object.entries(ROLES).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
            </select>
            <button type="button" aria-label={`Remove ${p.name}`} onClick={() => onChange({ people: f.people.filter((_, j) => j !== i) })} className="text-gray-400 hover:text-white p-1">
              <i className="fas fa-times"></i>
            </button>
          </div>
        ))}
        {f.people.length > 1 && <MatchToggle value={f.peopleMatch} onChange={(peopleMatch) => onChange({ peopleMatch })} />}
      </Group>

      <Group title="Year" open={!!(f.from || f.to)} summary={[f.from, f.to].filter(Boolean).join('\u2013')}>
        <div className="flex flex-wrap gap-2">
          {DECADES.map((d) => (
            <Chip key={d} on={isDecade(d)} onClick={() => onChange(isDecade(d) ? { from: '', to: '' } : { from: String(d), to: String(d + 9) })}>{`${d}s`}</Chip>
          ))}
        </div>
        <div className="flex items-center gap-2">
          <input inputMode="numeric" maxLength={4} placeholder="From" aria-label="From year" value={f.from} onChange={(e) => onChange({ from: e.target.value.replace(/\D/g, '') })} className={field} />
          <span className="text-gray-500">to</span>
          <input inputMode="numeric" maxLength={4} placeholder="Until" aria-label="Until year" value={f.to} onChange={(e) => onChange({ to: e.target.value.replace(/\D/g, '') })} className={field} />
        </div>
      </Group>

      <Group title="Rating and fame" open={!!(f.rating || f.fame)} summary={[f.rating && `${f.rating}+`, FAME[f.fame]?.label].filter(Boolean).join(', ')}>
        <div className="flex flex-wrap gap-2">{RATINGS.map((r) => single('rating', r, `${r}+`))}</div>
        <div className="flex flex-wrap gap-2">{Object.entries(FAME).map(([id, v]) => single('fame', id, v.label, v.hint))}</div>
      </Group>

      <Group title="Studio" open={!!f.studios.length} summary={names(f.studios)}>
        <Lookup placeholder="Find a production company" search={searchCompanies} onPick={(c) => { if (!f.studios.some((s) => s.id === c.id)) onChange({ studios: toggleNamed(f.studios, c) }); }} />
        <div className="flex flex-wrap gap-2">
          {withChosen(vocabulary.studios, f.studios).map((s) => (
            <Chip key={s.id} on={f.studios.some((x) => x.id === s.id)} onClick={() => onChange({ studios: toggleNamed(f.studios, s) })}>{s.name}</Chip>
          ))}
        </div>
      </Group>

      <Group title="About" open={!!(f.keywords.length || f.notKeywords.length)} summary={names(f.keywords)}>
        <Lookup placeholder="Topic, e.g. heist or time travel" search={searchKeywords} onPick={(k) => { if (!f.keywords.some((x) => x.id === k.id)) onChange({ keywords: toggleNamed(f.keywords, k), notKeywords: f.notKeywords.filter((x) => x.id !== k.id) }); }} />
        {f.keywords.length + f.notKeywords.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {f.keywords.map((k) => <Chip key={k.id} on title="Click to leave out instead" onClick={() => cycleKeyword(k)}>{k.name}</Chip>)}
            {f.notKeywords.map((k) => <Chip key={k.id} not title="Click to remove" onClick={() => cycleKeyword(k)}>{k.name}</Chip>)}
          </div>
        )}
        {f.keywords.length > 1 && <MatchToggle value={f.keywordMatch} onChange={(keywordMatch) => onChange({ keywordMatch })} />}
      </Group>

      <Group title="Length" open={!!f.length} summary={LENGTHS[f.length]?.label}>
        <div className="flex flex-wrap gap-2">{Object.entries(LENGTHS).map(([id, l]) => single('length', id, l.label, l.hint))}</div>
        {f.length && <p className="text-xs text-gray-500">{LENGTHS[f.length].hint}</p>}
      </Group>

      <Group title="Language and country" open={!!(f.language || f.country)} summary={[languages.find((l) => l.code === f.language)?.name, countries.find((c) => c.code === f.country)?.name].filter(Boolean).join(', ')}>
        <select aria-label="Original language" value={f.language} onChange={(e) => onChange({ language: e.target.value })} className={field}>
          <option value="">Any language</option>
          {languages.map((l) => <option key={l.code} value={l.code}>{l.name}</option>)}
        </select>
        <select aria-label="Country" value={f.country} onChange={(e) => onChange({ country: e.target.value })} className={field}>
          <option value="">Any country</option>
          {countries.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
        </select>
      </Group>

      {f.type !== 'tv' && (
        <Group title="Movie age rating" open={!!f.cert} summary={f.cert}>
          <div className="flex flex-wrap gap-2">{CERTS.map((c) => single('cert', c, c))}</div>
        </Group>
      )}

      {f.type !== 'movie' && (
        <Group title="TV network and status" open={!!(f.networks.length || f.status)} summary={[names(f.networks), STATUSES[f.status]?.label].filter(Boolean).join(', ')}>
          <div className="flex flex-wrap gap-2">{Object.entries(STATUSES).map(([id, s]) => single('status', id, s.label))}</div>
          <div className="flex flex-wrap gap-2">
            {withChosen(vocabulary.networks, f.networks).map((n) => (
              <Chip key={n.id} on={f.networks.some((x) => x.id === n.id)} onClick={() => onChange({ networks: toggleNamed(f.networks, n) })}>{n.name}</Chip>
            ))}
          </div>
        </Group>
      )}
    </div>
  );
}

/** Every US streaming service TMDB knows, for the "find another service" box. */
export async function fetchServices(): Promise<Named[]> {
  try {
    const lists = await Promise.all(['movie', 'tv'].map((t) => fetchFromTMDB(`/watch/providers/${t}`, { watch_region: 'US' })));
    const byId = new Map<number, Named>();
    lists.flatMap((l) => l.results || []).forEach((p: any) => byId.set(p.provider_id, { id: p.provider_id, name: p.provider_name }));
    return [...byId.values()].sort((a, b) => a.name.localeCompare(b.name));
  } catch {
    return [];
  }
}
