'use client';
import { useState } from 'react';
import Link from 'next/link';
import { CAPTIONS } from '../engine/captions';
import { LOOKS } from '../engine/looks';
import { FxPreview } from '../editor/catalog-preview';

export function Tabs<T extends string>({ value, set, items, label }: { value: T; set: (v: T) => void; items: { id: T; name: string; n: number }[]; label: string }) {
  return <div className="s-tabs" role="group" aria-label={label}>{items.map((t) => <button key={t.id} type="button" aria-pressed={value === t.id} onClick={() => set(t.id)}>{t.name} <span>{t.n}</span></button>)}</div>;
}
export function Wall() {
  const [tab, setTab] = useState<'caption' | 'look'>('caption');
  return (
    <>
      <Tabs label="Show" value={tab} set={setTab} items={[{ id: 'caption', name: 'Captions', n: CAPTIONS.length }, { id: 'look', name: 'Looks', n: LOOKS.length }]} />
      <ul className={`s-wall ${tab}`}>
        {tab === 'caption'
          ? CAPTIONS.map((c) => <li key={c.id}><Link href={`/effects/${c.id}`}><FxPreview kind="caption" id={c.id} className="s-fx" /><b>{c.name}</b></Link></li>)
          : LOOKS.map((l) => <li key={l.id}><div><FxPreview kind="look" id={l.id} className="s-fx" /><b>{l.name}</b><small>{l.note}</small></div></li>)}
      </ul>
    </>
  );
}
