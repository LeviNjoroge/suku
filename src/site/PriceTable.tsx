'use client';
import { useState } from 'react';
import Link from 'next/link';
import { PLANS, type PlanId } from '../lib/plans';

const IDS = Object.keys(PLANS) as PlanId[];
export function PriceTable({ full = false }: { full?: boolean }) {
  const [cur, setCur] = useState<'usd' | 'kes'>('usd');
  const price = (id: PlanId) => (cur === 'usd' ? `$${PLANS[id].usd}` : `KSh ${PLANS[id].kes.toLocaleString('en-US')}`);
  return (
    <div className="s-prices">
      <div className="s-tabs s-cur" role="group" aria-label="Currency"><button type="button" aria-pressed={cur === 'usd'} onClick={() => setCur('usd')}>US dollars</button><button type="button" aria-pressed={cur === 'kes'} onClick={() => setCur('kes')}>Kenya shillings</button></div>
      <ul>{IDS.map((id) => { const p = PLANS[id]; return (
        <li key={id} className={id === 'creator' ? 'is-main' : undefined}>
          <div className="s-plan-name"><h3>{p.name}</h3><p>{p.pitch}</p></div>
          <p className="s-price"><strong>{price(id)}</strong><span>{p.usd ? 'a month' : 'no card needed'}</span></p>
          <ul className="s-points">{(full ? p.points : p.points.slice(0, 3)).map((x) => <li key={x}>{x}</li>)}</ul>
          {id === 'free' ? <Link className="btn ghost" href="/try">Start free</Link> : <Link className={id === 'creator' ? 'btn' : 'btn ghost'} href={`/app/settings?plan=${id}`}>Choose {p.name}</Link>}
        </li>); })}</ul>
    </div>
  );
}
