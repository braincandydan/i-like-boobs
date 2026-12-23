import { useEffect, useState } from 'react';
import { getImageUrl, searchMulti } from '../lib/tmdb';
import { createUrl } from '../lib/utils';
import { roleForDepartment, toQuery } from '../lib/searchFilters';

/** Homepage search box: suggests titles and people while you type. Enter opens the full search page. */
export default function HomeSearch() {
  const [q, setQ] = useState('');
  const [results, setResults] = useState<any[] | null>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);

  useEffect(() => {
    setActive(-1);
    const text = q.trim();
    if (text.length < 2) { setResults(null); return; }
    let current = true;
    const timer = setTimeout(async () => {
      try {
        const data = await searchMulti(text);
        if (current) setResults(data.results.filter((r) => !r.adult && (r.poster_path || r.profile_path)).slice(0, 7));
      } catch {
        if (current) setResults(null); // Enter still works
      }
    }, 250);
    return () => { current = false; clearTimeout(timer); };
  }, [q]);

  const allUrl = createUrl(`/search?${toQuery({}, q)}`);
  const urlFor = (r: any) => r.media_type === 'person'
    ? createUrl(`/search?${toQuery({ people: [{ id: r.id, name: r.name, role: roleForDepartment(r.known_for_department) }] })}`)
    : createUrl(`/details?type=${r.media_type}&id=${r.id}`);
  const show = open && results !== null && q.trim().length >= 2;

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') setOpen(false);
    if (!show || !results?.length) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const size = results.length + 1; // -1 means the text box itself
      setActive((a) => ((a + 1 + (e.key === 'ArrowDown' ? 1 : -1) + size) % size) - 1);
    }
  };

  return (
    <form
      role="search" className="relative flex-1 min-w-0"
      onSubmit={(e) => {
        e.preventDefault();
        if (show && active >= 0 && results?.[active]) window.location.href = urlFor(results[active]);
        else window.location.href = q.trim() ? allUrl : createUrl('/search');
      }}
    >
      <i className="fas fa-search absolute left-4 top-1/2 -translate-y-1/2 text-gray-400"></i>
      <input
        type="text" value={q} autoComplete="off" placeholder="Search titles or people"
        role="combobox" aria-label="Search titles or people" aria-expanded={show} aria-controls="home-search-results" aria-autocomplete="list"
        aria-activedescendant={active >= 0 ? `home-result-${active}` : undefined}
        onChange={(e) => { setQ(e.target.value); setOpen(true); }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={onKeyDown}
        className="w-full h-12 pl-11 pr-4 text-base bg-gray-800 text-white border border-gray-600 rounded-xl focus:outline-none focus:border-white"
      />
      {show && (
        <div className="absolute top-full inset-x-0 mt-2 z-40 bg-gray-900 border border-gray-700 rounded-xl shadow-2xl overflow-hidden">
          <ul id="home-search-results" role="listbox">
            {results!.map((r, i) => (
              <li key={`${r.media_type}-${r.id}`} id={`home-result-${i}`} role="option" aria-selected={i === active}>
                <a href={urlFor(r)} tabIndex={-1} className={`flex items-center gap-3 px-3 py-2 hover:bg-gray-800 ${i === active ? 'bg-gray-800' : ''}`}>
                  <img src={getImageUrl(r.poster_path || r.profile_path, 'w92')} alt="" className={`w-9 h-12 object-cover ${r.media_type === 'person' ? 'rounded-full !h-9' : 'rounded'}`} />
                  <span className="min-w-0">
                    <span className="block text-white text-sm font-semibold truncate">{r.title || r.name}</span>
                    <span className="block text-gray-400 text-xs">
                      {r.media_type === 'person'
                        ? `${r.known_for_department || 'Person'}: see all their titles`
                        : [r.media_type === 'tv' ? 'TV' : 'Movie', (r.release_date || r.first_air_date || '').slice(0, 4)].filter(Boolean).join(' \u00b7 ')}
                    </span>
                  </span>
                </a>
              </li>
            ))}
          </ul>
          <a href={allUrl} className="block px-4 py-3 text-sm text-gray-300 hover:text-white hover:bg-gray-800 border-t border-gray-800">
            {results!.length ? `See all results for \u201c${q.trim()}\u201d` : `No quick matches. Search everything for \u201c${q.trim()}\u201d`}
          </a>
        </div>
      )}
    </form>
  );
}
