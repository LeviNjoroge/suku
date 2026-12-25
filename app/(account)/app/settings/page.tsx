import type { Metadata } from 'next';
import { PLANS } from '@/lib/plans';
import { features, renewing } from '@/server/env';
import { ok, pageCaller } from '@/server/http';
import { myState } from '@/server/usage';
import { Meters } from '../Meters';
import { Danger, Plans, Profile, Renewal } from './Settings';
export const metadata: Metadata = { title: 'Settings' };
type Sub = { provider: string; plan: 'creator' | 'studio'; mode: string; status: string; period_end: string | null };

export default async function Page({ searchParams }: { searchParams: Promise<{ paid?: string }> }) {
  const me = await pageCaller('/app/settings'), { paid } = await searchParams;
  const [state, subs, profile] = await Promise.all([myState(me.db), me.db.from('subscriptions').select('provider,plan,mode,status,period_end').neq('status', 'refunded').order('period_end', { ascending: false }), me.db.from('profiles').select('name,handle').maybeSingle()]);
  const rows = ok(subs) as Sub[], plan = PLANS[state.plan], now = rows.find((r) => r.plan === state.plan && r.period_end), renews = rows.find((r) => r.mode === 'subscription' && ['active', 'past_due'].includes(r.status));
  const date = (s: string) => new Date(s).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
  const f = features(), r = renewing();
  return (<>
    <div className="acc-head"><h1>Settings</h1></div>
    {paid === '1' && (state.plan === 'free' ? <p className="acc-note" role="status">Thanks. Your payment is being confirmed; reload this page in a minute.</p> : <p className="acc-note good" role="status">Paid. You are on {plan.name}.</p>)}
    {paid === 'wait' && <p className="acc-note" role="status">Your payment has not been confirmed yet. It usually takes under a minute; reload to check.</p>}
    {paid === '0' && <p className="acc-note" role="status">Nothing was charged.</p>}
    {renews?.status === 'past_due' && <p className="acc-note bad" role="alert">Your last renewal did not go through. Update your payment details to keep {PLANS[renews.plan].name}.</p>}
    <section className="acc-sec"><h2>You are on {plan.name}</h2>
      <p className="acc-dim">{state.plan === 'free' || !now?.period_end ? 'Limits reset on the first of each month.' : now.mode === 'subscription' && now.status === 'active' ? `Renews on ${date(now.period_end)}.` : `Paid until ${date(now.period_end)}. It does not renew.`}</p>
      {renews && <Renewal provider={renews.provider} />}
      <Meters state={state} /></section>
    <section className="acc-sec"><h2>{state.plan === 'free' ? 'Choose a plan' : 'Change or extend your plan'}</h2>
      <Plans plans={[PLANS.creator, PLANS.studio]} providers={[{ id: 'paystack', ready: f.paystack, renews: r.paystack }, { id: 'stripe', ready: f.stripe, renews: r.stripe }, { id: 'paypal', ready: f.paypal, renews: r.paypal }]} renewing={!!renews} /></section>
    <section className="acc-sec"><h2>You</h2><Profile id={me.id} email={me.email} first={ok(profile) ?? { name: '', handle: '' }} /></section>
    <section className="acc-sec"><h2>Your data</h2><Danger email={me.email} /></section>
  </>);
}
