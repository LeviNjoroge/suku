import 'server-only';
import Stripe from 'stripe';
import type { SupabaseClient } from '@supabase/supabase-js';
import { PASS_DAYS, PLANS, type PlanId } from '@/lib/plans';
import { siteUrl } from './env';
import { call, fail, ok, requireAdmin, type Caller } from './http';
import { hmac, same, sha256 } from './crypto';

export type Paid = Exclude<PlanId, 'free'>;
export type Mode = 'subscription' | 'pass';
type Status = 'active' | 'past_due' | 'cancelled' | 'refunded';
type Change = { user_id?: string | null; external_id: string; customer_id?: string | null; plan: Paid; mode: Mode; status: Status; period_end?: string | null; days?: number; event_at: string; meta?: Record<string, unknown> };
export type Row = { id: string; user_id: string; provider: 'stripe' | 'paystack' | 'paypal' | 'manual'; external_id: string; customer_id: string | null; plan: Paid; mode: Mode; status: Status; period_end: string | null; meta: Record<string, string> };
const paid = (p: unknown): Paid | null => (p === 'creator' || p === 'studio' ? p : null);
const e = process.env;
const iso = (t: number | string | undefined | null) => { const d = typeof t === 'number' ? new Date(t * 1000) : t ? new Date(t) : null; return d && !isNaN(+d) ? d.toISOString() : null; };
const uuid = (s: unknown) => (typeof s === 'string' && /^[0-9a-f-]{36}$/i.test(s) ? s : null);
const plusMonth = (from: string) => { const d = new Date(from), day = d.getUTCDate(); d.setUTCMonth(d.getUTCMonth() + 1); if (d.getUTCDate() !== day) d.setUTCDate(0); return d.toISOString(); };

/** One database transaction: remember the event, then apply it. Safe to call twice. */
async function apply(provider: string, eventId: string, type: string, change: Change | null, note?: string) {
  return ok(await requireAdmin().rpc('apply_billing', { p_provider: provider, p_event_id: eventId, p_type: type, p_note: note ?? null, p_sub: change })) as string;
}
export async function rowBy(provider: string, externalId: string): Promise<Row | null> {
  return ok(await requireAdmin().from('subscriptions').select('*').eq('provider', provider).eq('external_id', externalId).maybeSingle()) as Row | null;
}
export async function renewingRow(uid: string): Promise<Row | null> {
  const rows = ok(await requireAdmin().from('subscriptions').select('*').eq('user_id', uid).eq('mode', 'subscription').in('status', ['active', 'past_due']).order('created_at', { ascending: false }).limit(1)) as Row[];
  return rows[0] ?? null;
}

// ---------------------------------------------------------------- Stripe
export function stripe() {
  const base = e.STRIPE_BASE_URL ? new URL(e.STRIPE_BASE_URL) : null;
  return new Stripe(e.STRIPE_SECRET_KEY!, base ? { host: base.hostname, port: Number(base.port) || undefined, protocol: base.protocol.replace(':', '') as 'http' } : {});
}
async function stripeCheckout(me: Caller, plan: Paid, mode: Mode) {
  const p = PLANS[plan], known = ok(await requireAdmin().from('subscriptions').select('customer_id').eq('user_id', me.id).eq('provider', 'stripe').not('customer_id', 'is', null).limit(1)) as { customer_id: string }[];
  const metadata = { user_id: me.id, plan, mode };
  const s = await stripe().checkout.sessions.create({
    mode: mode === 'pass' ? 'payment' : 'subscription', client_reference_id: me.id, metadata,
    ...(known[0] ? { customer: known[0].customer_id } : { customer_email: me.email || undefined }),
    line_items: [{ quantity: 1, price_data: { currency: 'usd', unit_amount: Math.round(p.usd * 100), product_data: { name: mode === 'pass' ? `Suku ${p.name}, ${PASS_DAYS} days` : `Suku ${p.name}` }, ...(mode === 'pass' ? {} : { recurring: { interval: 'month' as const } }) } }],
    ...(mode === 'pass' ? { payment_intent_data: { metadata } } : { subscription_data: { metadata } }),
    success_url: `${siteUrl()}/app/settings?paid=1`, cancel_url: `${siteUrl()}/app/settings?paid=0`,
  });
  return s.url!;
}
export async function stripeWebhook(raw: string, signature: string | null) {
  let ev: Stripe.Event;
  try { ev = stripe().webhooks.constructEvent(raw, signature ?? '', e.STRIPE_WEBHOOK_SECRET!); } catch { return null; }
  const at = iso(ev.created)!;
  const done = (c: Change | null, note?: string) => apply('stripe', ev.id, ev.type, c, note);
  const sync = async (subId: string) => {
    const s = await stripe().subscriptions.retrieve(subId), item = s.items.data[0], plan = paid(s.metadata.plan);
    // The plan comes from our own metadata, so the price has to agree with it.
    if (!plan || item?.price.currency !== 'usd' || item.price.unit_amount !== PLANS[plan].usd * 100) return done(null, 'price does not match a plan');
    const status: Status | null = s.status === 'active' || s.status === 'trialing' ? (s.cancel_at_period_end || s.cancel_at ? 'cancelled' : 'active') : s.status === 'past_due' || s.status === 'unpaid' ? 'past_due' : s.status === 'canceled' ? 'cancelled' : null;
    if (!status) return done(null, `subscription is ${s.status}`);
    // On a failed renewal Stripe has already moved the period on; only a paid period counts.
    const end = status === 'past_due' ? item.current_period_start : s.status === 'canceled' ? s.ended_at ?? item.current_period_end : item.current_period_end;
    return done({ user_id: uuid(s.metadata.user_id), external_id: s.id, customer_id: typeof s.customer === 'string' ? s.customer : s.customer.id, plan, mode: 'subscription', status, period_end: iso(end), event_at: at });
  };
  switch (ev.type) {
    case 'checkout.session.completed': case 'checkout.session.async_payment_succeeded': {
      const s = ev.data.object;
      if (s.mode === 'subscription') return s.subscription ? sync(typeof s.subscription === 'string' ? s.subscription : s.subscription.id) : done(null);
      const plan = paid(s.metadata?.plan);
      if (s.mode !== 'payment' || s.payment_status !== 'paid') return done(null, 'not paid yet');
      if (!plan || s.currency !== 'usd' || s.amount_total !== PLANS[plan].usd * 100) return done(null, 'amount does not match a plan');
      return done({ user_id: uuid(s.metadata?.user_id), external_id: String(typeof s.payment_intent === 'string' ? s.payment_intent : s.payment_intent?.id ?? s.id), customer_id: typeof s.customer === 'string' ? s.customer : null, plan, mode: 'pass', status: 'active', days: PASS_DAYS, event_at: at });
    }
    case 'customer.subscription.created': case 'customer.subscription.updated': case 'customer.subscription.deleted': return sync(ev.data.object.id);
    case 'invoice.paid': case 'invoice.payment_failed': {
      const sub = ev.data.object.parent?.subscription_details?.subscription;
      return sub ? sync(typeof sub === 'string' ? sub : sub.id) : done(null);
    }
    case 'charge.refunded': {
      const c = ev.data.object, pi = typeof c.payment_intent === 'string' ? c.payment_intent : c.payment_intent?.id;
      return done(c.refunded && pi ? await refund('stripe', pi, at) : null);
    }
    default: return 'ignored';
  }
}
async function refund(provider: string, externalId: string, at: string): Promise<Change | null> {
  const r = await rowBy(provider, externalId);
  return r && r.mode === 'pass' ? { user_id: r.user_id, external_id: r.external_id, plan: r.plan, mode: 'pass', status: 'refunded', period_end: r.period_end, event_at: at } : null;
}

// ---------------------------------------------------------------- Paystack
const PAYSTACK = () => e.PAYSTACK_BASE_URL || 'https://api.paystack.co';
const psHeaders = () => ({ Authorization: `Bearer ${e.PAYSTACK_SECRET_KEY}`, 'Content-Type': 'application/json' });
const psPlan = (code: unknown): Paid | null => (code && code === e.PAYSTACK_PLAN_CREATOR ? 'creator' : code && code === e.PAYSTACK_PLAN_STUDIO ? 'studio' : null);
async function paystackCheckout(me: Caller, plan: Paid, mode: Mode) {
  const code = plan === 'creator' ? e.PAYSTACK_PLAN_CREATOR : e.PAYSTACK_PLAN_STUDIO;
  const r = await call(`${PAYSTACK()}/transaction/initialize`, { method: 'POST', headers: psHeaders(), body: JSON.stringify({
    email: me.email, amount: PLANS[plan].kes * 100, currency: 'KES', callback_url: `${siteUrl()}/api/billing/return/paystack`,
    metadata: { user_id: me.id, plan, mode, cancel_action: `${siteUrl()}/app/settings?paid=0` },
    // Paystack renews cards only. M-Pesa is offered on the one-off pass.
    ...(mode === 'pass' ? { channels: ['mobile_money', 'card'] } : { plan: code, channels: ['card'] }) }) });
  if (!r.ok || !r.json.data?.authorization_url) { console.error('[suku] paystack initialize', r.status); return fail('failed', 'Paystack could not start the payment. Try again or pick another way to pay.'); }
  return r.json.data.authorization_url as string;
}
/** Used by the webhook and by the return page, with the same event id, so it only counts once. */
async function paystackCharge(d: any) {
  const id = `charge:${d.reference}`, done = (c: Change | null, note?: string) => apply('paystack', id, 'charge.success', c, note);
  let meta = d.metadata; if (typeof meta === 'string') { try { meta = JSON.parse(meta); } catch { meta = {}; } } meta = meta && typeof meta === 'object' ? meta : {};
  const code = d.plan_object?.plan_code ?? d.plan?.plan_code ?? (typeof d.plan === 'string' ? d.plan : null), byCode = psPlan(code);
  const plan = byCode ?? (code ? null : paid(meta.plan)), at = iso(d.paid_at ?? d.paidAt ?? d.created_at) ?? new Date().toISOString();
  if (d.status !== 'success' || !plan || d.currency !== 'KES' || Number(d.amount) !== PLANS[plan].kes * 100) return done(null, 'amount, currency or plan does not match');
  if (!byCode) return done({ user_id: uuid(meta.user_id), external_id: String(d.reference), customer_id: d.customer?.customer_code, plan, mode: 'pass', status: 'active', days: PASS_DAYS, event_at: at });
  const ext = `${d.customer?.customer_code}:${code}`;
  return done({ user_id: await psUser(ext, uuid(meta.user_id), d.customer?.email), external_id: ext, customer_id: d.customer?.customer_code, plan, mode: 'subscription', status: 'active', period_end: plusMonth(at), event_at: at });
}
async function psUser(ext: string, fromMeta: string | null, email: unknown): Promise<string | null> {
  if (fromMeta) return fromMeta;
  const row = await rowBy('paystack', ext);
  if (row) return row.user_id;
  return typeof email === 'string' ? (ok(await requireAdmin().rpc('user_by_email', { p_email: email })) as string | null) : null;
}
export async function paystackWebhook(raw: string, signature: string | null) {
  if (!signature || !same(hmac('sha512', e.PAYSTACK_SECRET_KEY!, raw), signature)) return null;
  const ev = JSON.parse(raw), d = ev.data ?? {}, type = String(ev.event);
  if (type === 'charge.success') return paystackCharge(d);
  const id = `${type}:${sha256(raw)}`, done = (c: Change | null, note?: string) => apply('paystack', id, type, c, note);
  if (type === 'refund.processed') {
    const row = await rowBy('paystack', String(d.transaction_reference ?? d.transaction?.reference ?? ''));
    const full = row && Number(d.amount) >= PLANS[row.plan].kes * 100;
    return done(full ? await refund('paystack', row.external_id, new Date().toISOString()) : null);
  }
  const code = d.plan?.plan_code ?? null, sub = d.subscription ?? d;
  if (!['subscription.create', 'subscription.not_renew', 'subscription.disable', 'invoice.payment_failed'].includes(type)) return 'ignored';
  let ext = `${d.customer?.customer_code}:${code ?? sub.plan?.plan_code ?? ''}`, row = await rowBy('paystack', ext);
  if (!row && sub.subscription_code) { // invoices don't always carry the plan
    const rows = ok(await requireAdmin().from('subscriptions').select('*').eq('provider', 'paystack').contains('meta', { subscription_code: sub.subscription_code }).limit(1)) as Row[];
    if (rows[0]) { row = rows[0]; ext = row.external_id; }
  }
  const plan = psPlan(code) ?? row?.plan ?? null;
  if (!plan) return done(null, 'plan is not one of ours');
  const change = { user_id: row?.user_id ?? (await psUser(ext, null, d.customer?.email)), external_id: ext, customer_id: d.customer?.customer_code, plan, mode: 'subscription' as const,
    meta: { ...(sub.subscription_code ? { subscription_code: sub.subscription_code } : {}), ...(sub.email_token ? { email_token: sub.email_token } : {}) } };
  // Creation alone is not proof of payment: charge.success is what opens the plan.
  if (type === 'subscription.create') return done({ ...change, status: 'active', event_at: iso(d.createdAt ?? d.created_at) ?? new Date(0).toISOString() });
  const old = row?.meta?.subscription_code;
  if (old && sub.subscription_code && old !== sub.subscription_code) return done(null, 'about an earlier subscription');
  return done({ ...change, status: type === 'invoice.payment_failed' ? 'past_due' : 'cancelled', event_at: new Date().toISOString() });
}
export async function paystackReturn(reference: string) {
  const r = await call(`${PAYSTACK()}/transaction/verify/${encodeURIComponent(reference)}`, { headers: psHeaders() });
  if (!r.ok || r.json.data?.status !== 'success') return false;
  const out = await paystackCharge(r.json.data);
  return out === 'applied' || out === 'replay';
}

// ---------------------------------------------------------------- PayPal
const PAYPAL = () => e.PAYPAL_BASE_URL || (e.PAYPAL_ENV === 'live' ? 'https://api-m.paypal.com' : 'https://api-m.sandbox.paypal.com');
let ppCache: { token: string; until: number } | null = null;
async function pp(path: string, method = 'GET', data?: unknown, requestId?: string) {
  if (!ppCache || ppCache.until < Date.now()) {
    const t = await call(`${PAYPAL()}/v1/oauth2/token`, { method: 'POST', headers: { Authorization: `Basic ${Buffer.from(`${e.PAYPAL_CLIENT_ID}:${e.PAYPAL_CLIENT_SECRET}`).toString('base64')}`, 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'grant_type=client_credentials' });
    if (!t.ok) return fail('failed', 'PayPal did not accept our keys. Pick another way to pay for now.');
    ppCache = { token: t.json.access_token, until: Date.now() + (Number(t.json.expires_in) - 120) * 1000 };
  }
  return call(`${PAYPAL()}${path}`, { method, headers: { Authorization: `Bearer ${ppCache.token}`, 'Content-Type': 'application/json', ...(requestId ? { 'PayPal-Request-Id': requestId } : {}) }, body: data === undefined ? undefined : JSON.stringify(data) });
}
const ppPlan = (id: unknown): Paid | null => (id && id === e.PAYPAL_PLAN_CREATOR ? 'creator' : id && id === e.PAYPAL_PLAN_STUDIO ? 'studio' : null);
const approve = (j: any) => (j.links ?? []).find((l: any) => l.rel === 'approve' || l.rel === 'payer-action')?.href as string | undefined;
async function paypalCheckout(me: Caller, plan: Paid, mode: Mode) {
  const urls = { return_url: `${siteUrl()}/api/billing/return/paypal`, cancel_url: `${siteUrl()}/app/settings?paid=0`, brand_name: 'Suku', shipping_preference: 'NO_SHIPPING' };
  const r = mode === 'pass'
    ? await pp('/v2/checkout/orders', 'POST', { intent: 'CAPTURE', purchase_units: [{ custom_id: `${me.id}|${plan}`, description: `Suku ${PLANS[plan].name}, ${PASS_DAYS} days`, amount: { currency_code: 'USD', value: PLANS[plan].usd.toFixed(2) } }], application_context: { ...urls, user_action: 'PAY_NOW' } }, crypto.randomUUID())
    : await pp('/v1/billing/subscriptions', 'POST', { plan_id: plan === 'creator' ? e.PAYPAL_PLAN_CREATOR : e.PAYPAL_PLAN_STUDIO, custom_id: `${me.id}|${plan}`, application_context: { ...urls, user_action: 'SUBSCRIBE_NOW' } }, crypto.randomUUID());
  const url = approve(r.json);
  if (!r.ok || !url) { console.error('[suku] paypal create', r.status); return fail('failed', 'PayPal could not start the payment. Try again or pick another way to pay.'); }
  return url;
}
async function ppCaptured(c: any, custom: string | undefined) {
  const [uid, p] = String(c.custom_id ?? custom ?? '').split('|'), plan = paid(p), id = `capture:${c.id}`;
  if (c.status !== 'COMPLETED' || !plan || c.amount?.currency_code !== 'USD' || Number(c.amount.value) !== PLANS[plan].usd) {
    // A pending capture may complete later under the same id, so it must not use the id up.
    return c.status === 'COMPLETED' ? apply('paypal', id, 'capture', null, 'amount or plan does not match') : 'pending';
  }
  return apply('paypal', id, 'capture', { user_id: uuid(uid), external_id: c.id, plan, mode: 'pass', status: 'active', days: PASS_DAYS, event_at: iso(c.create_time) ?? new Date().toISOString() });
}
async function ppCaptureOrder(orderId: string) {
  let r = await pp(`/v2/checkout/orders/${encodeURIComponent(orderId)}/capture`, 'POST', {}, `cap-${orderId}`);
  if (!r.ok) r = await pp(`/v2/checkout/orders/${encodeURIComponent(orderId)}`); // already captured by the other path
  const u = r.json.purchase_units?.[0], c = u?.payments?.captures?.[0];
  return c ? ppCaptured(c, u.custom_id) : 'pending';
}
async function ppSync(subId: string, eventId: string, type: string, at: string) {
  const r = await pp(`/v1/billing/subscriptions/${encodeURIComponent(subId)}`);
  if (!r.ok) throw new Error(`paypal subscription lookup ${r.status}`);
  const s = r.json, plan = ppPlan(s.plan_id), [uid] = String(s.custom_id ?? '').split('|');
  if (!plan) return apply('paypal', eventId, type, null, 'plan is not one of ours');
  const last = s.billing_info?.last_payment;
  if (last && (last.amount?.currency_code !== 'USD' || Number(last.amount.value) !== PLANS[plan].usd)) return apply('paypal', eventId, type, null, 'amount does not match');
  const status: Status | null = s.status === 'ACTIVE' ? (Number(s.billing_info?.failed_payments_count) > 0 ? 'past_due' : 'active') : s.status === 'SUSPENDED' ? 'past_due' : s.status === 'CANCELLED' || s.status === 'EXPIRED' ? 'cancelled' : null;
  if (!status) return apply('paypal', eventId, type, null, `subscription is ${s.status}`);
  // Paid time is one month from the last payment; the next billing date alone proves nothing.
  const end = last?.time ? plusMonth(iso(last.time)!) : null;
  return apply('paypal', eventId, type, { user_id: uuid(uid), external_id: s.id, customer_id: s.subscriber?.payer_id, plan, mode: 'subscription', status, period_end: end, event_at: at });
}
export async function paypalWebhook(raw: string, h: Headers) {
  let ev: any; try { ev = JSON.parse(raw); } catch { return null; }
  if (!h.get('paypal-transmission-sig') || !e.PAYPAL_WEBHOOK_ID) return null;
  const v = await pp('/v1/notifications/verify-webhook-signature', 'POST', { auth_algo: h.get('paypal-auth-algo'), cert_url: h.get('paypal-cert-url'), transmission_id: h.get('paypal-transmission-id'), transmission_sig: h.get('paypal-transmission-sig'), transmission_time: h.get('paypal-transmission-time'), webhook_id: e.PAYPAL_WEBHOOK_ID, webhook_event: ev });
  if (!v.ok) throw new Error(`paypal verify ${v.status}`);
  if (v.json.verification_status !== 'SUCCESS') return null;
  const r = ev.resource ?? {}, type = String(ev.event_type), at = iso(ev.create_time) ?? new Date().toISOString();
  if (type.startsWith('BILLING.SUBSCRIPTION.')) return ppSync(r.id, ev.id, type, at);
  if (type === 'PAYMENT.SALE.COMPLETED' && r.billing_agreement_id) return ppSync(r.billing_agreement_id, ev.id, type, at);
  if (type === 'CHECKOUT.ORDER.APPROVED') return ppCaptureOrder(r.id);
  if (type === 'PAYMENT.CAPTURE.COMPLETED') return ppCaptured(r, r.custom_id);
  if (type === 'PAYMENT.CAPTURE.REFUNDED') {
    const id = (r.links ?? []).map((l: any) => /\/captures\/([^/]+)$/.exec(l.href)?.[1]).find(Boolean), row = id ? await rowBy('paypal', id) : null;
    return apply('paypal', ev.id, type, row && Number(r.amount?.value) >= PLANS[row.plan].usd ? await refund('paypal', id, at) : null);
  }
  return 'ignored';
}
export async function paypalReturn(q: URLSearchParams) {
  const sub = q.get('subscription_id'), order = q.get('token');
  const out = sub ? await ppSync(sub, `return:${sub}`, 'return', new Date().toISOString()) : order ? await ppCaptureOrder(order) : 'none';
  return out === 'applied' || out === 'replay';
}

// ---------------------------------------------------------------- shared
export async function checkout(me: Caller, plan: Paid, provider: 'stripe' | 'paystack' | 'paypal', mode: Mode) {
  if (mode === 'subscription') {
    const now = await renewingRow(me.id);
    if (now && now.period_end && +new Date(now.period_end) > Date.now() - 864e5) fail('bad_request', `Your ${PLANS[now.plan].name} plan already renews by itself. Cancel it first, then switch; you keep the time you paid for.`);
  }
  if (!me.email && provider === 'paystack') fail('bad_request', 'Add an email address to your account first.');
  return provider === 'stripe' ? stripeCheckout(me, plan, mode) : provider === 'paystack' ? paystackCheckout(me, plan, mode) : paypalCheckout(me, plan, mode);
}
/** Opens the provider's own page where one exists, otherwise stops the renewal here. */
export async function manage(row: Row): Promise<{ url: string } | { ok: true }> {
  if (row.provider === 'stripe' && row.customer_id) return { url: (await stripe().billingPortal.sessions.create({ customer: row.customer_id, return_url: `${siteUrl()}/app/settings` })).url };
  if (row.provider === 'paystack' && row.meta.subscription_code) {
    const r = await call(`${PAYSTACK()}/subscription/${encodeURIComponent(row.meta.subscription_code)}/manage/link`, { headers: psHeaders() });
    if (r.ok && r.json.data?.link) return { url: r.json.data.link };
  }
  await stop(row);
  return { ok: true };
}
/** Stops future payments. Throws when the provider does not confirm. */
export async function stop(row: Row, db: SupabaseClient = requireAdmin()) {
  if (row.provider === 'stripe') await stripe().subscriptions.update(row.external_id, { cancel_at_period_end: true });
  else if (row.provider === 'paystack') {
    let { subscription_code: code, email_token: token } = row.meta;
    if (code && !token) token = (await call(`${PAYSTACK()}/subscription/${encodeURIComponent(code)}`, { headers: psHeaders() })).json.data?.email_token;
    const r = code && token ? await call(`${PAYSTACK()}/subscription/disable`, { method: 'POST', headers: psHeaders(), body: JSON.stringify({ code, token }) }) : null;
    if (!r?.ok) fail('failed', 'Paystack did not confirm the cancellation. Try again, or use the link in your Paystack receipt.');
  } else if (row.provider === 'paypal') {
    const r = await pp(`/v1/billing/subscriptions/${encodeURIComponent(row.external_id)}/cancel`, 'POST', { reason: 'Cancelled by the customer' });
    if (!r.ok && r.status !== 422) fail('failed', 'PayPal did not confirm the cancellation. Try again, or cancel it in your PayPal account.');
  }
  ok(await db.from('subscriptions').update({ status: 'cancelled', event_at: new Date().toISOString() }).eq('id', row.id));
}
