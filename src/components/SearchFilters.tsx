import { type ReactNode, useEffect, useState } from 'react';
import { fetchFromTMDB, fetchLanguages, fetchRegions, getImageUrl, searchActors, searchCompanies, searchKeywords } from '../lib/tmdb';
import { FAME } from '../lib/browseState';
import type { SearchVocabulary } from '../data/searchVocabulary';
import { TOPICS } from '../lib/searchWords';
import {
  type ActiveFilter, type Match, type Named, type Role, type SearchFilters as Filters,
  ACCESS, CERTS, DECADES, EMPTY_FILTERS, GENRES, RATINGS, ROLES, SERVICES, STATUSES, roleForDepartment,
} from '../lib/searchFilters';
import { Icon } from './FinderIcons';

export type GroupId = 'type' | 'genre' | 'time' | 'services' | 'rating' | 'years' | 'people' | 'studios' | 'topics' | 'language' | 'fame' | 'cert' | 'network';

export const GROUPS: Record<GroupId, { title: string; keys: (keyof Filters)[] }> = {
  type: { title: 'Movies or shows', keys: ['type'] },
  genre: { title: 'Genre', keys: ['genres', 'notGenres', 'genreMatch'] },
  time: { title: 'Time', keys: ['under', 'over', 'length'] },
  services: { title: 'Our services', keys: ['services', 'access'] },
  rating: { title: 'Rating', keys: ['rating'] },
  years: { title: 'Years', keys: ['from', 'to'] },
  people: { title: 'People', keys: ['people', 'peopleMatch'] },
  studios: { title: 'Studio', keys: ['studios'] },
  topics: { title: 'Topic', keys: ['keywords', 'notKeywords', 'keywordMatch'] },
  language: { title: 'Language and country', keys: ['language', 'country'] },
  fame: { title: 'How well known', keys: ['fame'] },
  cert: { title: 'Age rating', keys: ['cert'] },
  network: { title: 'TV network and status', keys: ['networks', 'status'] },
};

/** Which group a filter in use belongs to. */
export const groupOf = (filter: ActiveFilter) =>
  (Object.keys(GROUPS) as GroupId[]).find((g) => GROUPS[g].keys.some((k) => k in filter.remove))!;

/** Changes that empty one group. */
export const clearGroup = (group: GroupId): Partial<Filters> =>
  Object.fromEntries(GROUPS[group].keys.map((k) => [k, EMPTY_FILTERS[k]]));

export const TYPES = { movie: 'Movies', tv: 'Shows', all: 'Movies and shows' };
const TIMES: [string, string, string][] = [
  ['Any length', '', ''], ['Under 90 min', '90', ''], ['Under 100 min', '100', ''], ['Under 2 hours', '120', ''], ['Over 2 hours', '', '120'],
];

/* ---------- services this person pays for, remembered in this browser ---------- */
const SAVED = 'notflix_services';
export function savedServices(): string[] {
  try {
    const saved = JSON.parse(localStorage.getItem(SAVED) || '[]');
    return Array.isArray(saved) ? saved.map(String) : [];
  } catch {
    return [];
  }
}
function saveServices(keys: string[]) {
  try { localStorage.setItem(SAVED, JSON.stringify(keys)); } catch { /* storage unavailable */ }
}

function Toggle({ on, not, title, onClick, children }: { on: boolean; not?: boolean; title?: string; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" className={`btn ${not ? 'no' : ''}`} aria-pressed={on || !!not} title={title} onClick={onClick}>
      {(on || not) && <Icon name={not ? 'x' : 'ok'} />}{children}
    </button>
  );
}

function Choice<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: Record<T, string>; onChange: (value: T) => void }) {
  return (
    <div className="seg" role="group" aria-label={label}>
      {(Object.keys(options) as T[]).map((key) => (
        <button key={key} type="button" className="btn" aria-pressed={value === key} onClick={() => onChange(key)}>{options[key]}</button>
      ))}
    </div>
  );
}
const MATCH: Record<Match, string> = { all: 'All of these', any: 'Any of these' };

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
        type="text" value={q} placeholder={placeholder} aria-label={placeholder} autoComplete="off"
        onChange={(e) => setQ(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter' && options?.[0]) { e.preventDefault(); pick(options[0]); } }}
      />
      {options && (
        <ul className="found">
          {options.map((item) => (
            <li key={item.id}>
              <button type="button" onClick={() => pick(item)}>
                {image && (image(item) ? <img src={getImageUrl(image(item)!, 'w92')} alt="" /> : <span className="face" />)}
                <span>{item.name}</span>
                {detail?.(item) && <small>{detail(item)}</small>}
              </button>
            </li>
          ))}
          {!options.length && <li className="msg">Nothing is called “{q.trim()}”.</li>}
        </ul>
      )}
    </div>
  );
}

const toggle = (items: string[], id: string) => (items.includes(id) ? items.filter((x) => x !== id) : [...items, id]);
const has = (items: Named[], id: number) => items.some((x) => x.id === id);
const toggleNamed = (items: Named[], item: Named) =>
  has(items, item.id) ? items.filter((x) => x.id !== item.id) : [...items, { id: item.id, name: item.name }];
/** Quick picks plus anything chosen that isn't one of them */
const withChosen = (picks: Named[], chosen: Named[]) => [...picks, ...chosen.filter((c) => !has(picks, c.id))];

type Region = { code: string; name: string };
type Want = 'want' | 'not';
const WANT: Record<Want, string> = { want: 'We want', not: 'Leave out' };

/** The controls for one group, or for all groups when `only` is not set. */
export default function SearchFilters({ filters: f, vocabulary, onChange, only, leaveOut, inUse }: {
  filters: Filters;
  vocabulary: SearchVocabulary;
  onChange: (patch: Partial<Filters>) => void;
  only?: GroupId;
  leaveOut?: boolean; // start on "Leave out"
  inUse: ActiveFilter[];
}) {
  const [genreMode, setGenreMode] = useState<Want>(leaveOut ? 'not' : 'want');
  const [topicMode, setTopicMode] = useState<Want>('want');
  const [allGenres, setAllGenres] = useState(false);
  const [years, setYears] = useState({ from: f.from, to: f.to });
  useEffect(() => setYears({ from: f.from, to: f.to }), [f.from, f.to]);
  const [services, setServices] = useState<Named[]>([]);
  const [languages, setLanguages] = useState<Region[]>([]);
  const [countries, setCountries] = useState<Region[]>([]);
  useEffect(() => {
    const byName = (a: Region, b: Region) => a.name.localeCompare(b.name);
    if (!only || only === 'services') fetchServices().then(setServices);
    if (!only || only === 'language') {
      fetchLanguages().then((l) => setLanguages(l.map((x) => ({ code: x.iso_639_1, name: x.english_name })).sort(byName)));
      fetchRegions().then((r) => setCountries(r.map((x) => ({ code: x.iso_3166_1, name: x.english_name })).sort(byName)));
    }
  }, [only]);

  const single = (key: 'rating' | 'fame' | 'cert' | 'status' | 'access', id: string, label: string, title?: string) => (
    <Toggle key={id} on={f[key] === id} title={title} onClick={() => onChange({ [key]: f[key] === id ? '' : id })}>{label}</Toggle>
  );
  const chosen = (id: string) => f.genres.includes(id) || f.notGenres.includes(id);
  const genres = GENRES.filter((g) => chosen(g.id) || f.type === 'all' || g[f.type]);
  const shownGenres = allGenres ? genres : genres.filter((g) => chosen(g.id) || !['history', 'kids', 'music', 'news', 'soap', 'talk', 'tv-movie', 'war', 'western'].includes(g.id));
  const pickGenre = (id: string) => onChange(genreMode === 'not'
    ? { notGenres: toggle(f.notGenres, id), genres: f.genres.filter((g) => g !== id) }
    : { genres: toggle(f.genres, id), notGenres: f.notGenres.filter((g) => g !== id) });
  const pickTopic = (k: Named) => onChange(topicMode === 'not'
    ? { notKeywords: toggleNamed(f.notKeywords, k), keywords: f.keywords.filter((x) => x.id !== k.id) }
    : { keywords: toggleNamed(f.keywords, k), notKeywords: f.notKeywords.filter((x) => x.id !== k.id) });
  const setServiceKeys = (keys: string[]) => { saveServices(keys); onChange({ services: keys }); };
  // With no service filter on, a click adds to the services this browser remembers
  const pickService = (key: string) => setServiceKeys(f.services.length ? toggle(f.services, key) : [...new Set([...savedServices(), key])]);
  const typeYear = (key: 'from' | 'to', value: string) => {
    const digits = value.replace(/\D/g, '');
    setYears((prev) => ({ ...prev, [key]: digits }));
    if (!digits || /^(18|19|20)\d\d$/.test(digits)) onChange({ [key]: digits });
  };
  const newFrom = String(new Date().getFullYear() - 1);

  const body: Record<GroupId, () => ReactNode> = {
    type: () => <Choice label="Movies or shows" value={f.type} options={TYPES} onChange={(type) => onChange({ type })} />,
    genre: () => (
      <>
        <Choice label="Want these genres or leave them out" value={genreMode} options={WANT} onChange={setGenreMode} />
        <div className="row">
          {shownGenres.map((g) => (
            <Toggle key={g.id} on={f.genres.includes(g.id)} not={f.notGenres.includes(g.id)} onClick={() => pickGenre(g.id)}>
              {f.notGenres.includes(g.id) ? `No ${g.label}` : g.label}
            </Toggle>
          ))}
          {shownGenres.length < genres.length && <button type="button" className="btn line" onClick={() => setAllGenres(true)}>All genres</button>}
        </div>
        {f.genres.length > 1 && <Choice label="How to combine genres" value={f.genreMatch} options={MATCH} onChange={(genreMatch) => onChange({ genreMatch })} />}
      </>
    ),
    time: () => (
      <>
        <div className="row">
          {TIMES.map(([label, under, over]) => (
            <Toggle key={label} on={!f.length && f.under === under && f.over === over} onClick={() => onChange({ under, over, length: '' })}>{label}</Toggle>
          ))}
        </div>
        <p>{f.type === 'movie' ? 'For another length, type it in the search box, for example “under 105”.' : 'For shows, this is the length of one episode.'}</p>
      </>
    ),
    services: () => (
      <>
        <p>Choose the services that you pay for. This browser remembers them.</p>
        <div className="row">
          {SERVICES.map((s) => <Toggle key={s.key} on={f.services.includes(s.key)} onClick={() => pickService(s.key)}>{s.name}</Toggle>)}
          {f.services.filter((k) => !SERVICES.some((s) => s.key === k)).map((k) => (
            <Toggle key={k} on onClick={() => pickService(k)}>{services.find((s) => String(s.id) === k)?.name || `Service ${k}`}</Toggle>
          ))}
        </div>
        <Lookup
          placeholder="Find another service"
          search={async (q) => services.filter((s) => s.name.toLowerCase().includes(q.trim().toLowerCase()))}
          onPick={(s) => {
            const key = SERVICES.find((x) => x.ids.includes(s.id))?.key || String(s.id);
            if (!f.services.includes(key)) pickService(key);
          }}
        />
        <div className="row">{Object.entries(ACCESS).map(([id, a]) => single('access', id, a.label))}</div>
        <p>Services are for the United States.</p>
      </>
    ),
    rating: () => <div className="row">{RATINGS.map((r) => single('rating', r, `${r}+`))}</div>,
    years: () => (
      <>
        <div className="row">
          <Toggle on={f.from === newFrom && !f.to} onClick={() => onChange(f.from === newFrom && !f.to ? { from: '', to: '' } : { from: newFrom, to: '' })}>New</Toggle>
          {DECADES.map((d) => {
            const on = f.from === String(d) && f.to === String(d + 9);
            return <Toggle key={d} on={on} onClick={() => onChange(on ? { from: '', to: '' } : { from: String(d), to: String(d + 9) })}>{`${d}s`}</Toggle>;
          })}
        </div>
        <div className="two">
          <label>From <input type="text" inputMode="numeric" maxLength={4} value={years.from} onChange={(e) => typeYear('from', e.target.value)} /></label>
          <label>Until <input type="text" inputMode="numeric" maxLength={4} value={years.to} onChange={(e) => typeYear('to', e.target.value)} /></label>
        </div>
      </>
    ),
    people: () => (
      <>
        <Lookup
          placeholder="Actor, director or writer" search={searchActors} image={(p) => p.profile_path} detail={(p) => p.known_for_department}
          onPick={(p) => { if (!has(f.people, p.id)) onChange({ people: [...f.people, { id: p.id, name: p.name, role: roleForDepartment(p.known_for_department) }] }); }}
        />
        {f.people.map((p, i) => (
          <div key={p.id} className="person">
            <b>{p.name}</b>
            <select aria-label={`Job of ${p.name}`} value={p.role} onChange={(e) => onChange({ people: f.people.map((x, j) => (j === i ? { ...x, role: e.target.value as Role } : x)) })}>
              {Object.entries(ROLES).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
            </select>
            <button type="button" className="btn" aria-label={`Remove ${p.name}`} onClick={() => onChange({ people: f.people.filter((_, j) => j !== i) })}><Icon name="x" /></button>
          </div>
        ))}
        {f.people.length > 1 && <Choice label="How to combine people" value={f.peopleMatch} options={MATCH} onChange={(peopleMatch) => onChange({ peopleMatch })} />}
      </>
    ),
    studios: () => (
      <>
        <Lookup placeholder="Find a production company" search={searchCompanies} onPick={(c) => { if (!has(f.studios, c.id)) onChange({ studios: toggleNamed(f.studios, c) }); }} />
        <div className="row">
          {withChosen(vocabulary.studios, f.studios).map((s) => <Toggle key={s.id} on={has(f.studios, s.id)} onClick={() => onChange({ studios: toggleNamed(f.studios, s) })}>{s.name}</Toggle>)}
        </div>
      </>
    ),
    topics: () => (
      <>
        <Choice label="Want these topics or leave them out" value={topicMode} options={WANT} onChange={setTopicMode} />
        <Lookup placeholder="Find another topic" search={searchKeywords} onPick={(k) => { if (!has(topicMode === 'not' ? f.notKeywords : f.keywords, k.id)) pickTopic(k); }} />
        <div className="row">
          {withChosen(TOPICS, [...f.keywords, ...f.notKeywords]).map((k) => (
            <Toggle key={k.id} on={has(f.keywords, k.id)} not={has(f.notKeywords, k.id)} onClick={() => pickTopic(k)}>{has(f.notKeywords, k.id) ? `Not ${k.name}` : k.name}</Toggle>
          ))}
        </div>
        {f.keywords.length > 1 && <Choice label="How to combine topics" value={f.keywordMatch} options={MATCH} onChange={(keywordMatch) => onChange({ keywordMatch })} />}
      </>
    ),
    language: () => (
      <>
        <select aria-label="Original language" value={f.language} onChange={(e) => onChange({ language: e.target.value })}>
          <option value="">Any language</option>
          {languages.map((l) => <option key={l.code} value={l.code}>{l.name}</option>)}
        </select>
        <select aria-label="Country" value={f.country} onChange={(e) => onChange({ country: e.target.value })}>
          <option value="">Any country</option>
          {countries.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
        </select>
      </>
    ),
    fame: () => <div className="row">{Object.entries(FAME).map(([id, v]) => single('fame', id, v.label, v.hint))}</div>,
    cert: () => <div className="row">{CERTS.map((c) => single('cert', c, c))}</div>,
    network: () => (
      <>
        <div className="row">{Object.entries(STATUSES).map(([id, s]) => single('status', id, s.label))}</div>
        <div className="row">
          {withChosen(vocabulary.networks, f.networks).map((n) => <Toggle key={n.id} on={has(f.networks, n.id)} onClick={() => onChange({ networks: toggleNamed(f.networks, n) })}>{n.name}</Toggle>)}
        </div>
      </>
    ),
  };

  if (only) return <div className="group">{body[only]()}</div>;
  const visible = (Object.keys(GROUPS) as GroupId[]).filter((g) => !(g === 'cert' && f.type === 'tv' && !f.cert) && !(g === 'network' && f.type === 'movie' && !f.networks.length && !f.status));
  return (
    <>
      {visible.map((g) => {
        const labels = inUse.filter((c) => groupOf(c) === g).map((c) => c.label);
        return (
          <Group key={g} title={GROUPS[g].title} summary={g === 'type' ? TYPES[f.type] : labels.join(', ')} startOpen={g === 'type' || g === 'genre' || labels.length > 0}>
            {body[g]()}
          </Group>
        );
      })}
    </>
  );
}

function Group({ title, summary, startOpen, children }: { title: string; summary: string; startOpen: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(startOpen);
  return (
    <details open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>{title}<span>{summary}</span><Icon name="down" /></summary>
      <div className="group">{children}</div>
    </details>
  );
}

/** Every US streaming service TMDB knows, for the "find another service" box. */
let servicesRequest: Promise<Named[]> | null = null;
export function fetchServices(): Promise<Named[]> {
  servicesRequest ??= Promise.all(['movie', 'tv'].map((t) => fetchFromTMDB(`/watch/providers/${t}`, { watch_region: 'US' })))
    .then((lists) => {
      const byId = new Map<number, Named>();
      lists.flatMap((l) => l.results || []).forEach((p: any) => byId.set(p.provider_id, { id: p.provider_id, name: p.provider_name }));
      return [...byId.values()].sort((a, b) => a.name.localeCompare(b.name));
    })
    .catch(() => { servicesRequest = null; return []; });
  return servicesRequest;
}
