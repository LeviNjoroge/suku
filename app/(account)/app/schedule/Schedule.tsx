'use client';
import { useEffect, useState } from 'react';
export type PostRow = { id: string; network: string; account_id: string | null; title: string; caption: string; at: string; status: string; error: string | null; url: string | null };
export type Account = { id: string; network: string; name: string; status: string };
const WORD: Record<string, string> = { scheduled: 'Scheduled', publishing: 'Posting now', posted: 'Posted', failed: 'Not posted' };
const monday = (d: Date) => { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; };
const add = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const local = (s: string) => { const d = new Date(s); return new Date(+d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 16); };
const arrow = (d: string) => <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>;

export function Schedule({ posts: first, accounts: firstAccounts, networks, max }: { posts: PostRow[]; accounts: Account[]; networks: { id: string; name: string; ready: boolean }[]; max: number }) {
  const [posts, setPosts] = useState(first), [accounts, setAccounts] = useState(firstAccounts), [error, setError] = useState(''), [moving, setMoving] = useState<string | null>(null), [when, setWhen] = useState('');
  // Dates are in the visitor's time zone, which the server doesn't know, so the week is drawn after loading.
  const [week, setWeek] = useState<Date | null>(null);
  useEffect(() => setWeek(monday(new Date())), []);
  const send = async (url: string, method: string, body?: unknown) => {
    setError('');
    const r = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }).catch(() => null);
    if (r?.ok) return true;
    setError((await r?.json().catch(() => null))?.error ?? 'We could not reach Suku. Check your connection.'); return false;
  };
  const cancel = async (p: PostRow) => { if (confirm('Cancel this post?') && (await send(`/api/posts?id=${p.id}`, 'DELETE'))) setPosts((l) => l.filter((x) => x.id !== p.id)); };
  const move = async (p: PostRow) => { const at = new Date(when); if (isNaN(+at)) return setError('Pick a date and time.'); if (await send('/api/posts', 'PATCH', { id: p.id, at: at.toISOString() })) { setPosts((l) => l.map((x) => (x.id === p.id ? { ...x, at: at.toISOString(), status: 'scheduled', error: null } : x))); setMoving(null); } };
  const drop = async (a: Account) => { if (confirm(`Disconnect ${a.name}? Posts waiting for it will be cancelled.`) && (await send(`/api/social/accounts?id=${a.id}`, 'DELETE'))) { setAccounts((l) => l.filter((x) => x.id !== a.id)); setPosts((l) => l.filter((p) => p.account_id !== a.id || p.status !== 'scheduled')); } };
  const net = (id: string) => networks.find((n) => n.id === id)?.name ?? id;
  const today = new Date().toDateString(), fmt = (d: Date, o: Intl.DateTimeFormatOptions) => d.toLocaleDateString('en-GB', o);
  return (<>
    {error && <p className="acc-note bad" role="alert">{error}</p>}
    <section className="acc-sec">
      <div className="acc-head" style={{ marginBottom: 12 }}>
        <h2 style={{ margin: 0 }}>{week ? `${fmt(week, { day: 'numeric', month: 'long' })} to ${fmt(add(week, 6), { day: 'numeric', month: 'long' })}` : 'This week'}</h2>
        {week && <div className="acc-week"><button aria-label="Week before" onClick={() => setWeek(add(week, -7))}>{arrow('M15 5l-7 7 7 7')}</button><button className="acc-link" style={{ width: 'auto', padding: '0 14px' }} onClick={() => setWeek(monday(new Date()))}>Today</button><button aria-label="Week after" onClick={() => setWeek(add(week, 7))}>{arrow('M9 5l7 7-7 7')}</button></div>}
      </div>
      {week && [0, 1, 2, 3, 4, 5, 6].map((i) => { const d = add(week, i), here = posts.filter((p) => new Date(p.at).toDateString() === d.toDateString()); return (
        <div className={`acc-day${d.toDateString() === today ? ' today' : ''}`} key={i}><h3>{fmt(d, { weekday: 'short', day: 'numeric' })}</h3>
          {!here.length ? <p className="acc-dim">Nothing planned</p> : <ul className="acc-rows">{here.map((p) => <li key={p.id}>
            <time dateTime={p.at} style={{ fontVariantNumeric: 'tabular-nums' }}>{new Date(p.at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}</time>
            <div className="grow"><strong>{p.title || p.caption.slice(0, 70) || 'Untitled video'}</strong><p className="acc-dim">{net(p.network)}, {accounts.find((a) => a.id === p.account_id)?.name ?? 'disconnected account'}</p>{p.error && <p className="acc-dim">{p.error}{p.status === 'scheduled' ? ' We will try again.' : ''}</p>}</div>
            <span className={`acc-tag ${p.status}`}>{WORD[p.status]}</span>
            {moving === p.id ? <form className="acts" onSubmit={(e) => { e.preventDefault(); move(p); }}><input className="acc-input" type="datetime-local" aria-label="New date and time" value={when} onChange={(e) => setWhen(e.target.value)} /><button className="acc-link">Save</button><button type="button" className="acc-link" onClick={() => setMoving(null)}>Close</button></form>
              : <div className="acts">{p.url && <a className="acc-link" href={p.url} target="_blank" rel="noreferrer">View</a>}{['scheduled', 'failed'].includes(p.status) && <>{p.account_id && <button className="acc-link" onClick={() => { setMoving(p.id); setWhen(local(p.status === 'failed' ? new Date(Date.now() + 6e5).toISOString() : p.at)); }}>{p.status === 'failed' ? 'Try again' : 'Move'}</button>}<button className="acc-link danger" onClick={() => cancel(p)}>Cancel</button></>}</div>}
          </li>)}</ul>}</div>); })}
      <p className="acc-dim" style={{ marginTop: 16 }}>To add a post, open a video, finish it, and choose Schedule.</p>
    </section>
    <section className="acc-sec"><h2>Accounts you post to</h2>
      <p className="acc-dim" style={{ marginBottom: 14 }}>{max ? `${accounts.length} of ${max} connected on your plan.` : <>Posting is part of the Creator and Studio plans. <a href="/app/settings">See plans</a></>}</p>
      <ul className="acc-rows">
        {accounts.map((a) => <li key={a.id}><div className="grow"><strong>{a.name}</strong><p className="acc-dim">{net(a.network)}</p></div>{a.status === 'reconnect' && <a className="acc-link" href={`/api/social/connect/${a.network}`}>Connect again</a>}<button className="acc-link danger" onClick={() => drop(a)}>Disconnect</button></li>)}
        {networks.map((n) => <li key={n.id}><div className="grow"><strong>{n.name}</strong></div>{!n.ready ? <span className="acc-dim">Not set up yet</span> : max > accounts.length ? <a className="acc-link" href={`/api/social/connect/${n.id}`}>Connect</a> : <span className="acc-dim">{max ? 'No room on your plan' : 'Paid plans'}</span>}</li>)}
      </ul></section>
  </>);
}
