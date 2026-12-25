'use client';
import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { CAPTIONS } from '../engine/captions';
import { EFFECTS, MOMENTS } from '../engine/effects';
import { LOOKS } from '../engine/looks';
import { FxPreview } from '../editor/catalog-preview';
import { Tabs } from './Wall';

/** Mounts its preview only once the card is near the screen. */
export function LazyFx({ kind, id }: { kind: 'effect' | 'caption' | 'look'; id: string }) {
  const ref = useRef<HTMLDivElement>(null), [near, setNear] = useState(false);
  useEffect(() => { const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setNear(true); io.disconnect(); } }, { rootMargin: '300px' }); if (ref.current) io.observe(ref.current); return () => io.disconnect(); }, []);
  return <div ref={ref} className="s-lazy">{near && <FxPreview kind={kind} id={id} className="s-fx" />}</div>;
}
/** The most visual ones lead; the rest keep the catalogue's order. */
const LEAD = ['back-word', 'studio', 'split-board', 'sticker', 'headline', 'tick-list', 'back-count', 'chat', 'word-wall', 'versus', 'rays', 'bars', 'grid-hall', 'slam', 'corner'];
const rank = (id: string) => { const i = LEAD.indexOf(id); return i < 0 ? LEAD.length : i; };
type Tab = 'effect' | 'caption' | 'look';
const has = (q: string, ...f: string[]) => { const s = f.join(' ').toLowerCase(); return q.toLowerCase().split(/\s+/).every((w) => s.includes(w)); };

export function Catalog() {
  const [tab, setTab] = useState<Tab>('effect'), [q, setQ] = useState(''), [moment, setMoment] = useState(''), dq = useDeferredValue(q.trim());
  const list = useMemo(() => {
    if (tab === 'caption') return CAPTIONS.filter((c) => has(dq, c.name, c.note)).map((c) => ({ id: c.id, name: c.name, note: c.note, free: c.free, tag: '' }));
    if (tab === 'look') return LOOKS.filter((l) => has(dq, l.name, l.note)).map((l) => ({ id: l.id, name: l.name, note: l.note, free: l.free, tag: '' }));
    return EFFECTS.filter((e) => (!moment || e.moment === moment) && has(dq, e.name, e.blurb, e.say, e.moment)).map((e) => ({ id: e.id, name: e.name, note: e.blurb, free: e.free, tag: e.moment })).sort((a, b) => rank(a.id) - rank(b.id));
  }, [tab, dq, moment]);
  return (
    <div className="s-cat">
      <div className="s-cat-bar">
        <Tabs label="Catalogue" value={tab} set={(t) => { setTab(t); setMoment(''); }} items={[{ id: 'effect', name: 'Effects', n: EFFECTS.length }, { id: 'caption', name: 'Captions', n: CAPTIONS.length }, { id: 'look', name: 'Looks', n: LOOKS.length }]} />
        <label className="s-search"><span className="sr">Search the catalogue</span><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="6.5" /><path d="M16 16l4.5 4.5" /></svg><input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search the catalogue" /></label>
      </div>
      {tab === 'effect' && <div className="s-chips" role="group" aria-label="Filter by moment"><button type="button" aria-pressed={!moment} onClick={() => setMoment('')}>Any moment</button>{MOMENTS.map((m) => <button key={m} type="button" aria-pressed={moment === m} onClick={() => setMoment(moment === m ? '' : m)}>{m}</button>)}</div>}
      <p className="s-found" role="status">{list.length} {list.length === 1 ? 'result' : 'results'}</p>
      {list.length ? <ul className="s-grid">{list.map((x) => { const body = <><LazyFx kind={tab} id={x.id} /><span className="s-card-t"><b>{x.name}</b>{x.free && <i>Free</i>}</span><small>{x.note}</small></>;
        return <li key={`${tab}-${x.id}`}>{tab === 'look' ? <Link href="/try?sample=1">{body}</Link> : <Link href={`/effects/${x.id}`}>{body}</Link>}</li>; })}</ul>
        : <div className="s-empty"><h2>Nothing matches “{q}”</h2><p>Try a plainer word, such as number, list or zoom.</p><button type="button" className="btn ghost" onClick={() => { setQ(''); setMoment(''); }}>Clear the search</button></div>}
    </div>
  );
}
