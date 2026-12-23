import { type MouseEvent, useEffect, useState } from 'react';
import { type HomeList, dayNumber, loadHomeLists } from '../data/homeLists';
import { getImageUrl } from '../lib/tmdb';
import { createUrl } from '../lib/utils';
import type { MediaType } from '../lib/browseState';

export interface InitialHome {
  day: number; // the day the lists were made for
  movie: HomeList[];
  tv: HomeList[];
}

const href = (item: any) => createUrl(`/details?type=${item.type}&id=${item.id}`);
const facts = (item: any) =>
  [item.year, item.runtime ? `${item.runtime} min` : '', item.rating ? `rated ${item.rating.toFixed(1)}` : ''].filter(Boolean).join(', ');

function Still({ item, large }: { item: any; large?: boolean }) {
  return (
    <a className="still" href={href(item)}>
      <img src={getImageUrl(item.backdrop_path, large ? 'w1280' : 'w780')} alt="" loading="lazy" />
      <span className="cap">
        <b>{item.title}</b>
        <span>{facts(item)}</span>
        {large && <span className="over">{item.overview}</span>}
      </span>
    </a>
  );
}

function Rank({ items }: { items: any[] }) {
  const [active, setActive] = useState(0);
  return (
    <div className="rank">
      <ol>
        {items.map((item, i) => (
          <li key={item.id}>
            <a href={href(item)} className={i === active ? 'on' : ''} onMouseEnter={() => setActive(i)} onFocus={() => setActive(i)}>
              <i>{i + 1}</i><span>{item.title}</span><small>{item.runtime ? `${item.runtime} min` : item.year}</small>
            </a>
          </li>
        ))}
      </ol>
      <Still item={items[active] || items[0]} />
    </div>
  );
}

function List({ list, onMix }: { list: HomeList; onMix: (query: string) => void }) {
  const seeAll = (
    <a className="btn line" href={createUrl(`/?${list.more}`)} aria-label={`See all: ${list.title}`}
      onClick={(e: MouseEvent) => { if (e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); onMix(list.more); }}>
      See all{list.total ? ` ${list.total.toLocaleString('en-US')}` : ''}
    </a>
  );
  if (list.kind === 'director') {
    return (
      <section className="home-list director">
        <div><h2>{list.title}</h2>{seeAll}</div>
        <div className="posters">
          {list.items.map((item) => <a key={item.id} href={href(item)}><img src={getImageUrl(item.poster_path, 'w342')} alt={item.title} loading="lazy" /></a>)}
        </div>
      </section>
    );
  }
  return (
    <section className="home-list">
      <div className="list-head"><h2>{list.title}</h2>{seeAll}</div>
      {list.kind === 'stills' && <div className="stills">{list.items.map((item, i) => <Still key={item.id} item={item} large={i === 0} />)}</div>}
      {list.kind === 'rank' && <Rank items={list.items} />}
      {list.kind === 'short' && (
        <div className="short">
          {list.items.map((item) => (
            <a key={item.id} href={href(item)}>
              <img src={getImageUrl(item.poster_path, 'w185')} alt="" loading="lazy" />
              <span>{item.runtime > 0 && <strong>{item.runtime} <small>min</small></strong>}<b>{item.title}</b>{item.year}</span>
            </a>
          ))}
        </div>
      )}
      {list.kind === 'decades' && (
        <div className="decades">{list.items.map((item) => <div key={item.id}><strong>{item.decade}</strong><Still item={item} /></div>)}</div>
      )}
    </section>
  );
}

/** Shows the lists made at build time, then today's when the build is from an earlier day. */
export default function HomeLists({ initial, type, onMix }: { initial: InitialHome; type: MediaType; onMix: (query: string) => void }) {
  const [fresh, setFresh] = useState<Partial<Record<MediaType, HomeList[]>>>({});
  const lists = fresh[type] || initial[type];

  useEffect(() => {
    const day = dayNumber();
    if (fresh[type] || (day === initial.day && initial[type].length)) return;
    let current = true;
    const key = `notflix_home_${type}_${day}`;
    const load = async () => {
      let loaded: HomeList[] = [];
      try { loaded = JSON.parse(sessionStorage.getItem(key) || '[]'); } catch { /* storage unavailable */ }
      if (!loaded.length) {
        loaded = await loadHomeLists(type, day);
        try { if (loaded.length) sessionStorage.setItem(key, JSON.stringify(loaded)); } catch { /* storage unavailable */ }
      }
      // Keep the older lists if today's could not be loaded
      if (current && (loaded.length || !initial[type].length)) setFresh((prev) => ({ ...prev, [type]: loaded }));
    };
    load();
    return () => { current = false; };
  }, [type]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!lists.length) {
    return <p className="msg">{fresh[type] ? 'The lists could not be loaded. Check your connection, or search above.' : 'Loading\u2026'}</p>;
  }
  return <>{lists.map((list) => <List key={list.title} list={list} onMix={onMix} />)}</>;
}
