'use client';
import { useState } from 'react';
import { PASS_DAYS, type Plan } from '@/lib/plans';
import { supabaseBrowser } from '@/lib/supabase/client';

type Provider = 'paystack' | 'stripe' | 'paypal';
const post = async (url: string, body: unknown = {}) => {
  const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null);
  const j = await r?.json().catch(() => null);
  if (!r?.ok) throw new Error(j?.error ?? 'We could not reach Suku. Check your connection.');
  return j;
};
export function Renewal({ provider }: { provider: string }) {
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const page = provider !== 'paypal';
  const go = async () => { if (!page && !confirm('Stop your plan from renewing? You keep it until the date above.')) return; setBusy(true); setError(''); try { const r = await post('/api/billing/manage'); if (r.url) location.assign(r.url); else location.reload(); } catch (e) { setError((e as Error).message); setBusy(false); } };
  return <><button className="acc-link" onClick={go} disabled={busy}>{page ? 'Manage payment or cancel' : 'Cancel renewal'}</button>{error && <p className="acc-note bad" role="alert">{error}</p>}</>;
}
export function Plans({ plans, providers, renewing }: { plans: Plan[]; providers: { id: Provider; ready: boolean; renews: boolean }[]; renewing: boolean }) {
  const first = providers.find((p) => p.ready);
  const [plan, setPlan] = useState<string>('creator'), [mode, setMode] = useState<'subscription' | 'pass'>(first?.renews && !renewing ? 'subscription' : 'pass'), [by, setBy] = useState<Provider | null>(first?.id ?? null), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const p = plans.find((x) => x.id === plan)!, way = providers.find((x) => x.id === by), open = (x: (typeof providers)[number]) => x.ready && (mode === 'pass' || x.renews);
  const price = by === 'paystack' ? `KES ${p.kes.toLocaleString('en')}` : `$${p.usd}`;
  const NAMES: Record<Provider, [string, string]> = { paystack: [mode === 'pass' ? 'M-Pesa or card' : 'Card, in shillings', `KES ${p.kes.toLocaleString('en')} with Paystack`], stripe: ['Card, in dollars', `$${p.usd} with Stripe`], paypal: ['PayPal', `$${p.usd}`] };
  const pay = async () => { setBusy(true); setError(''); try { location.assign((await post('/api/billing/checkout', { plan, provider: by, mode })).url); } catch (e) { setError((e as Error).message); setBusy(false); } };
  return (
    <div className="acc-panel">
      <fieldset className="acc-choose"><legend>Plan</legend><div className="acc-opts">{plans.map((x) => <label key={x.id}><input type="radio" name="plan" checked={plan === x.id} onChange={() => setPlan(x.id)} />{x.name}<small>{x.points.join('. ')}.</small></label>)}</div></fieldset>
      <fieldset className="acc-choose"><legend>How long</legend><div className="acc-opts">
        <label><input type="radio" name="mode" checked={mode === 'subscription'} disabled={renewing || !providers.some((x) => x.renews)} onChange={() => setMode('subscription')} />Every month<small>{renewing ? 'Cancel your current renewal first' : 'Renews until you cancel'}</small></label>
        <label><input type="radio" name="mode" checked={mode === 'pass'} onChange={() => setMode('pass')} />{PASS_DAYS} days, once<small>Never renews. Works with M-Pesa</small></label></div></fieldset>
      <fieldset className="acc-choose"><legend>Pay with</legend><div className="acc-opts">{providers.map((x) => <label key={x.id}><input type="radio" name="by" checked={by === x.id} disabled={!open(x)} onChange={() => setBy(x.id)} />{NAMES[x.id][0]}<small>{!x.ready ? 'Not set up yet' : !open(x) ? `Only for ${PASS_DAYS} days` : NAMES[x.id][1]}</small></label>)}</div></fieldset>
      {error && <p className="acc-note bad" role="alert">{error}</p>}
      <button className="btn" onClick={pay} disabled={busy || !way || !open(way)}>{!first ? "Payments aren't set up yet" : busy ? 'Opening checkout' : `Pay ${price}${mode === 'subscription' ? ' a month' : ''}`}</button>
    </div>
  );
}
export function Profile({ id, email, first }: { id: string; email: string; first: { name: string; handle: string } }) {
  const [say, setSay] = useState('');
  const save = async (e: React.FormEvent<HTMLFormElement>) => { e.preventDefault(); const f = new FormData(e.currentTarget); const r = await supabaseBrowser()?.from('profiles').update({ name: String(f.get('name')).trim(), handle: String(f.get('handle')).trim().replace(/^@/, '') }).eq('id', id); setSay(!r || r.error ? 'That did not save. Try again.' : 'Saved.'); };
  return <form className="acc-form acc-panel" style={{ maxWidth: 480 }} onSubmit={save}><p className="acc-dim">Signed in as {email}</p>
    <label className="acc-field"><span>Name</span><input className="acc-input" name="name" defaultValue={first.name} maxLength={120} autoComplete="name" /></label>
    <label className="acc-field"><span>Handle shown on videos</span><input className="acc-input" name="handle" defaultValue={first.handle} maxLength={59} /></label>
    <p><button className="btn">Save</button> <span role="status" style={{ marginLeft: 12 }}>{say}</span></p></form>;
}
export function Danger({ email }: { email: string }) {
  const [open, setOpen] = useState(false), [typed, setTyped] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const go = async (e: React.FormEvent) => { e.preventDefault(); setBusy(true); setError(''); try { await post('/api/account/delete', { confirm: typed }); location.assign('/'); } catch (x) { setError((x as Error).message); setBusy(false); } };
  return <div style={{ display: 'grid', gap: 10, justifyItems: 'start' }}>
    <p className="acc-dim">Raw footage is removed 60 days after you last edit a project. Your edits and finished videos stay.</p>
    <a className="acc-link" href="/api/account/export" download>Download everything we hold about you</a>
    {!open ? <button className="acc-link danger" onClick={() => setOpen(true)}>Delete my account</button> : <form className="acc-form acc-panel" style={{ maxWidth: 480 }} onSubmit={go}>
      <p>This stops any renewal, then deletes your projects, footage, finished videos and connected accounts. It cannot be undone.</p>
      <label className="acc-field"><span>Type {email} to confirm</span><input className="acc-input" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" /></label>
      {error && <p className="acc-note bad" role="alert" style={{ margin: 0 }}>{error}</p>}
      <p style={{ display: 'flex', gap: 20 }}><button className="btn" style={{ background: '#b3263d' }} disabled={busy || typed.trim().toLowerCase() !== email.toLowerCase()}>{busy ? 'Deleting' : 'Delete everything'}</button><button type="button" className="acc-link" onClick={() => setOpen(false)}>Keep my account</button></p></form>}
  </div>;
}
