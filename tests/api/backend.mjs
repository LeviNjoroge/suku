// node tests/api/backend.mjs   (KEEP=1 leaves everything running for a look in the browser)
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { createServerClient } from '@supabase/ssr';
import { createClient } from '@supabase/supabase-js';
import { ANON, asked, files, mock, PORT, psql, SERVICE, sleep, startDb, startGateway, startMock, startSite, stopAll } from './stack.mjs';

const GATE = `http://localhost:${PORT.gate}`, SITE = `http://localhost:${PORT.site}`, only = process.argv[2];
let pass = 0; const failed = [];
const test = async (name, fn) => { if (only && !name.includes(only)) return; try { await fn(); pass++; console.log('ok  ', name); } catch (e) { failed.push(name); console.log('FAIL', name, '\n     ', String(e.stack ?? e).split('\n').slice(0, 6).join('\n      ')); } };
const one = (sql) => psql(sql).split('\n')[0];
const admin = createClient(GATE, SERVICE, { auth: { persistSession: false } });
const doc = (o = {}) => ({ v: 1, title: 'Test', aspect: '9:16', lang: 'en', handle: '', sources: [{ id: 's1', name: 'a.mp4', kind: 'video', dur: 10, w: 1080, h: 1920 }], clips: [{ id: 'c1', src: 's1', a: 0, b: 10 }],
  words: [{ id: 'w1', src: 's1', a: 0.5, b: 1, text: 'Hello' }, { id: 'w2', src: 's1', a: 1.1, b: 1.6, text: 'there' }, { id: 'w3', src: 's1', a: 5, b: 5.5, text: 'friend' }], fx: [], sfx: [], style: { look: 'plain', grade: 'none', caption: { on: true, style: 'steady', y: 0.7, size: 1 } }, ...o });

async function person(email) {
  const { data, error } = await admin.auth.admin.createUser({ email, password: 'password-123', email_confirm: true }); if (error) throw error;
  const jar = new Map();
  const db = createServerClient(GATE, ANON, { cookies: { getAll: () => [...jar].map(([name, value]) => ({ name, value })), setAll: (l) => l.forEach((c) => (c.value ? jar.set(c.name, c.value) : jar.delete(c.name))) } });
  const s = await db.auth.signInWithPassword({ email, password: 'password-123' }); if (s.error) throw s.error;
  const extra = new Map();
  const go = async (path, o = {}) => {
    const r = await fetch(SITE + path, { method: o.method ?? (o.body ? 'POST' : 'GET'), redirect: 'manual', body: o.body ? JSON.stringify(o.body) : undefined,
      headers: { origin: SITE, 'content-type': 'application/json', cookie: [...jar, ...extra].map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('; '), ...o.headers } });
    for (const c of r.headers.getSetCookie()) { const [k, ...v] = c.split(';')[0].split('='); if (k.startsWith('suku')) extra.set(k, decodeURIComponent(v.join('='))); }
    const text = await r.text(); let json; try { json = JSON.parse(text); } catch { json = null; }
    return { status: r.status, json, text, to: r.headers.get('location'), headers: r.headers };
  };
  return { id: data.user.id, email, db, go, token: s.data.session.access_token };
}
const plan = (p, name, days = 30) => psql(`delete from public.subscriptions where user_id='${p.id}' and provider='manual'; ${name ? `insert into public.subscriptions (user_id, provider, external_id, plan, period_end) values ('${p.id}', 'manual', 'm-${p.id}', '${name}', now() + interval '${days} days')` : ''}`);
const planOf = (p) => one(`select public.plan_of('${p.id}')`);
const post = (path, body, headers = {}) => fetch(SITE + path, { method: 'POST', body, headers }).then(async (r) => ({ status: r.status, json: await r.json().catch(() => null), headers: r.headers }));

try {
  await startDb(); await startGateway(); await startMock(); const site = await startSite();
  const A = await person('amina@example.com'), B = await person('brian@example.com');
  const mk = async (p, d = doc()) => { const r = await p.db.from('projects').insert({ title: d.title, doc: d }).select().single(); if (r.error) throw r.error; return r.data; };
  const pa = await mk(A);

  // ---------- database rules
  await test('rls: B cannot read, change, delete or impersonate A', async () => {
    assert.equal((await B.db.from('projects').select('*').eq('id', pa.id)).data.length, 0);
    assert.equal((await B.db.from('projects').update({ title: 'x' }).eq('id', pa.id).select()).data.length, 0);
    assert.equal((await B.db.from('projects').delete().eq('id', pa.id).select()).data.length, 0);
    assert.ok((await B.db.from('projects').insert({ user_id: A.id, doc: {} })).error);
    assert.ok((await A.db.from('projects').update({ user_id: B.id }).eq('id', pa.id)).error);
  });
  await test('rls: signed-out people get nothing', async () => { const anon = createClient(GATE, ANON, { auth: { persistSession: false } }); for (const t of ['projects', 'profiles', 'posts', 'subscriptions', 'usage', 'plan_limits']) assert.ok((await anon.from(t).select('*')).error, t); });
  await test('rls: B cannot upload into, list, sign or delete A files', async () => {
    assert.ok(!(await A.db.storage.from('media').upload(`${A.id}/${pa.id}/s1.mp4`, Buffer.from('aaaa'))).error);
    assert.ok((await B.db.storage.from('media').upload(`${A.id}/${pa.id}/x.mp4`, Buffer.from('b'))).error);
    assert.equal((await B.db.storage.from('media').list(`${A.id}/${pa.id}`)).data.length, 0);
    assert.ok((await B.db.storage.from('media').createSignedUrl(`${A.id}/${pa.id}/s1.mp4`, 60)).error);
    await B.db.storage.from('media').remove([`${A.id}/${pa.id}/s1.mp4`]); assert.ok(files.has(`media/${A.id}/${pa.id}/s1.mp4`));
  });
  await test('people cannot upgrade themselves or touch usage, tokens or server functions', async () => {
    assert.ok((await A.db.from('subscriptions').insert({ user_id: A.id, provider: 'manual', external_id: 'x', plan: 'studio', period_end: '2099-01-01' })).error);
    for (const [t, v] of [['usage', { amount: 0 }], ['subscriptions', { plan: 'studio' }], ['plan_limits', { exports: 999 }], ['posts', { status: 'posted' }], ['social_accounts', { name: 'x' }]]) assert.ok((await A.db.from(t).update(v).neq('created_at', 'x')).error, t);
    assert.ok((await A.db.from('social_tokens').select('*')).error); assert.ok((await A.db.from('billing_events').select('*')).error); assert.ok((await A.db.from('subscriptions').select('meta')).error);
    for (const [f, a] of [['apply_billing', { p_provider: 'manual', p_event_id: '1', p_type: 'x' }], ['adjust_usage', { uid: A.id, kind: 'exports', delta: -5 }], ['spend', { uid: B.id, kind: 'exports', amount: 1, cap: null }], ['plan_of', { uid: B.id }], ['claim_posts', { n: 1 }], ['user_by_email', { p_email: B.email }]]) assert.ok((await A.db.rpc(f, a)).error, f);
  });
  await test('documents over 2 MB are refused', async () => assert.ok((await A.db.from('projects').insert({ doc: { a: 'x'.repeat(2_000_001) } })).error));
  await test('a profile appears with the account', async () => assert.equal((await A.db.from('profiles').select('id')).data[0].id, A.id));
  await test('limits: come from the plan, a huge max changes nothing, negatives refused, parallel calls cannot overshoot', async () => {
    const r = await Promise.all(Array.from({ length: 8 }, () => A.db.rpc('take_usage', { kind: 'exports', amount: 1, max: 9999 })));
    assert.equal(r.filter((x) => x.data?.allowed).length, 3);
    assert.ok((await A.db.rpc('take_usage', { kind: 'exports', amount: -5 })).error); assert.ok((await A.db.rpc('take_usage', { kind: 'exports', amount: 'NaN' })).error); assert.ok((await A.db.rpc('take_usage', { kind: 'gold', amount: 1 })).error);
  });

  // ---------- routes
  await test('me: signed out and signed in', async () => {
    const o = (await fetch(`${SITE}/api/me`).then((r) => r.json())); assert.equal(o.user, null); assert.equal(o.plan, 'free'); assert.equal(o.features.stripe, true);
    const r = await A.go('/api/me'); assert.equal(r.json.user.email, A.email); assert.equal(r.json.usage.exports, 3);
  });
  await test('writes need sign-in and our own origin', async () => {
    assert.equal((await post('/api/exports', '{}', { origin: SITE })).status, 401);
    assert.equal((await A.go('/api/exports', { body: {}, headers: { origin: 'https://evil.example' } })).status, 403);
    assert.equal((await post('/api/exports', '{}')).status, 403);
  });
  await test('exports: refused at the limit, unmarked once paid', async () => {
    assert.deepEqual((await A.go('/api/exports', { body: {} })).json, { allowed: false, watermark: true, left: 0 });
    plan(A, 'creator'); assert.deepEqual((await A.go('/api/exports', { body: {} })).json, { allowed: true, watermark: false, left: 36 }); plan(A, null);
  });
  await test('transcribe: words back, true length charged, audio deleted, other folders refused', async () => {
    const path = `${A.id}/${pa.id}/audio.m4a`; await A.db.storage.from('media').upload(path, Buffer.from('x'));
    const r = await A.go('/api/transcribe', { body: { path, seconds: 6, lang: 'en' } });
    assert.deepEqual(r.json, { words: [{ a: 0, b: 0.4, text: 'Hello' }, { a: 0.5, b: 1, text: 'there' }], lang: 'eng' });
    assert.match(asked(/speech-to-text/)[0].data, /scribe_v3[\s\S]*source_url[\s\S]*language_code/); assert.equal(asked(/speech-to-text/)[0].headers['xi-api-key'], 'x');
    assert.equal(Number(one(`select amount from public.usage where user_id='${A.id}' and kind='minutes'`)), 1); assert.ok(!files.has(`media/${path}`));
    assert.equal((await A.go('/api/transcribe', { body: { path: `${B.id}/x.wav`, seconds: 1 } })).status, 400);
    assert.equal((await A.go('/api/transcribe', { body: { path: `${A.id}/x.wav`, seconds: 900 } })).status, 402);
    mock.stt = [{ detail: 'no' }, 500]; await A.db.storage.from('media').upload(path, Buffer.from('x')); assert.equal((await A.go('/api/transcribe', { body: { path, seconds: 60 } })).status, 502); mock.stt = null;
    assert.equal(Number(one(`select amount from public.usage where user_id='${A.id}' and kind='minutes'`)), 1);
  });
  await test('chat: good operations kept, bad ones dropped, tool not forced, prompt cached', async () => {
    const reply = (content) => () => [{ id: 'm', type: 'message', role: 'assistant', model: 'x', content, stop_reason: 'end_turn', usage: { input_tokens: 1, output_tokens: 1 } }, 200];
    mock.chat = reply([{ type: 'tool_use', id: 't', name: 'edit_video', input: { reply: 'Cut it.', ops: [{ op: 'remove_words', ids: ['w2'] }, { op: 'explode' }, { op: 'look', id: 'nope' }] } }]);
    const r = await A.go('/api/chat', { body: { message: 'cut there', doc: doc(), history: [{ role: 'user', text: 'hi' }, { role: 'assistant', text: 'yes' }] } });
    assert.equal(r.status, 200, r.text); assert.deepEqual(r.json.ops, [{ op: 'remove_words', ids: ['w2'] }]);
    const q = asked(/v1\/messages/)[0].data; assert.equal(q.tool_choice.type, 'auto'); assert.equal(q.temperature, undefined); assert.equal(q.system[0].cache_control.type, 'ephemeral'); assert.equal(q.model, 'claude-sonnet-5-6'); assert.equal(q.messages.length, 3);
    mock.chat = reply([{ type: 'text', text: 'Which part?' }]); assert.deepEqual((await A.go('/api/chat', { body: { message: 'x', doc: doc() } })).json, { reply: 'Which part?', ops: [] });
    assert.equal((await A.go('/api/chat', { body: { message: 'x', doc: { v: 2 } } })).status, 400);
    mock.chat = () => [{ error: { type: 'invalid_request_error', message: 'no' } }, 400]; assert.equal((await A.go('/api/chat', { body: { message: 'x', doc: doc() } })).status, 502);
    assert.equal(Number(one(`select amount from public.usage where user_id='${A.id}' and kind='messages'`)), 2);
  });
  await test('learn: unknown ids fall away', async () => {
    mock.chat = () => [{ id: 'm', type: 'message', role: 'assistant', model: 'x', stop_reason: 'tool_use', usage: { input_tokens: 1, output_tokens: 1 }, content: [{ type: 'tool_use', id: 't', name: 'save_style', input: { name: 'Quick cuts', notes: ['Fast'], style: { grade: 'warm', font: 'Comic', accent: 'red', caption: { upper: true, style: 'zzz', y: 0.6 } } } }] }, 200];
    const r = await A.go('/api/learn', { body: { frames: ['data:image/jpeg;base64,AAAA'], stats: { cutsPerMin: 20, dur: 30 } } });
    assert.deepEqual(r.json, { name: 'Quick cuts', notes: ['Fast'], style: { grade: 'warm', caption: { upper: true, y: 0.6 } } });
  });

  // ---------- billing
  const stripeSend = (ev, secret = 'whsec_test') => { const raw = JSON.stringify({ object: 'event', api_version: 'x', created: Math.floor(Date.now() / 1000), ...ev }), t = Math.floor(Date.now() / 1000); return post('/api/billing/webhook/stripe', raw, { 'stripe-signature': `t=${t},v1=${createHmac('sha256', secret).update(`${t}.${raw}`).digest('hex')}` }); };
  const psSend = (event, data, secret = 'ps_secret') => { const raw = JSON.stringify({ event, data }); return post('/api/billing/webhook/paystack', raw, { 'x-paystack-signature': createHmac('sha512', secret).update(raw).digest('hex') }); };
  const ppSend = (ev) => post('/api/billing/webhook/paypal', JSON.stringify({ create_time: new Date().toISOString(), ...ev }), { 'paypal-transmission-sig': 's', 'paypal-transmission-id': 'i' });
  const clear = (p) => psql(`delete from public.subscriptions where user_id='${p.id}'`);
  await test('checkout: right address and right amount for every provider and mode', async () => {
    const go = (provider, mode, plan = 'creator') => A.go('/api/billing/checkout', { body: { plan, provider, mode } });
    assert.match((await go('stripe', 'subscription')).json.url, /checkout\.stripe/); let q = asked(/checkout\/sessions/).at(-1).data; assert.equal(q['line_items[0][price_data][unit_amount]'], '1200'); assert.equal(q['line_items[0][price_data][recurring][interval]'], 'month'); assert.equal(q.mode, 'subscription');
    await go('stripe', 'pass', 'studio'); q = asked(/checkout\/sessions/).at(-1).data; assert.equal(q.mode, 'payment'); assert.equal(q['line_items[0][price_data][unit_amount]'], '2900');
    assert.match((await go('paystack', 'subscription')).json.url, /paystack/); q = asked(/initialize/).at(-1).data; assert.equal(q.plan, 'PLN_c'); assert.deepEqual(q.channels, ['card']); assert.equal(q.amount, 150000); assert.equal(q.currency, 'KES');
    await go('paystack', 'pass'); q = asked(/initialize/).at(-1).data; assert.deepEqual(q.channels, ['mobile_money', 'card']); assert.equal(q.plan, undefined);
    assert.match((await go('paypal', 'subscription')).json.url, /approve\/sub/); assert.match((await go('paypal', 'pass')).json.url, /approve\/order/); assert.equal(asked(/v2\/checkout\/orders$/).at(-1).data.purchase_units[0].amount.value, '12.00');
  });
  const sub = (o = {}) => ({ id: 'sub_1', object: 'subscription', status: 'active', customer: 'cus_1', cancel_at_period_end: false, metadata: { user_id: A.id, plan: 'creator' }, items: { data: [{ current_period_start: Math.floor(Date.now() / 1000), current_period_end: Math.floor(Date.now() / 1000) + 30 * 86400, price: { currency: 'usd', unit_amount: 1200 } }] }, ...o });
  await test('stripe: bad signature, activation, replay, wrong price, stale event, cancel, refund', async () => {
    mock.subs.sub_1 = sub(); const ev = { id: 'evt_1', type: 'customer.subscription.created', data: { object: { id: 'sub_1' } } };
    assert.equal((await stripeSend(ev, 'wrong')).status, 400); assert.equal(planOf(A), 'free');
    assert.equal((await stripeSend(ev)).json.result, 'applied'); assert.equal(planOf(A), 'creator'); assert.equal((await stripeSend(ev)).json.result, 'replay');
    assert.equal((await A.go('/api/billing/checkout', { body: { plan: 'studio', provider: 'stripe', mode: 'subscription' } })).status, 400);
    assert.match((await A.go('/api/billing/manage', { body: {} })).json.url, /billing\.stripe/);
    mock.subs.sub_1 = sub({ metadata: { user_id: A.id, plan: 'studio' } }); await stripeSend({ ...ev, id: 'evt_2' }); assert.equal(planOf(A), 'creator');
    mock.subs.sub_1 = sub({ cancel_at_period_end: true }); await stripeSend({ ...ev, id: 'evt_3', type: 'customer.subscription.updated', created: Math.floor(Date.now() / 1000) + 5 });
    mock.subs.sub_1 = sub(); await stripeSend({ ...ev, id: 'evt_4', created: 1000 }); assert.equal(one(`select status from public.subscriptions where external_id='sub_1'`), 'cancelled'); assert.equal(planOf(A), 'creator');
    clear(A); const cs = { object: 'checkout.session', id: 'cs_9', mode: 'payment', payment_status: 'paid', currency: 'usd', amount_total: 2900, payment_intent: 'pi_9', metadata: { user_id: A.id, plan: 'studio' } };
    await stripeSend({ id: 'evt_5', type: 'checkout.session.completed', data: { object: { ...cs, amount_total: 100 } } }); assert.equal(planOf(A), 'free');
    await stripeSend({ id: 'evt_6', type: 'checkout.session.completed', data: { object: cs } }); assert.equal(planOf(A), 'studio');
    await stripeSend({ id: 'evt_7', type: 'charge.refunded', data: { object: { id: 'ch', refunded: true, payment_intent: 'pi_9' } } }); assert.equal(planOf(A), 'free'); clear(A);
  });
  await test('stripe: a failed renewal gives no free month', async () => {
    const now = Math.floor(Date.now() / 1000); mock.subs.sub_2 = sub({ id: 'sub_2', status: 'past_due', items: { data: [{ current_period_start: now - 3 * 86400, current_period_end: now + 27 * 86400, price: { currency: 'usd', unit_amount: 1200 } }] } });
    await stripeSend({ id: 'evt_pd', type: 'customer.subscription.updated', data: { object: { id: 'sub_2' } } }); assert.equal(planOf(A), 'free'); clear(A);
  });
  await test('paystack: pass by M-Pesa, bad signature, wrong amount or currency, replay, passes stack', async () => {
    const d = { status: 'success', reference: 'r1', amount: 150000, currency: 'KES', paid_at: new Date().toISOString(), metadata: { user_id: B.id, plan: 'creator', mode: 'pass' }, customer: { customer_code: 'CUS_b', email: B.email }, plan: {} };
    assert.equal((await psSend('charge.success', d, 'nope')).status, 400); await psSend('charge.success', { ...d, reference: 'r0', amount: 100 }); await psSend('charge.success', { ...d, reference: 'r00', currency: 'NGN' }); assert.equal(planOf(B), 'free');
    assert.equal((await psSend('charge.success', d)).json.result, 'applied'); assert.equal(planOf(B), 'creator'); assert.equal((await psSend('charge.success', d)).json.result, 'replay');
    mock.psVerify = d; assert.match((await B.go('/api/billing/return/paystack?reference=r1')).to, /paid=1/); assert.equal(one(`select count(*) from public.subscriptions where user_id='${B.id}'`), '1');
    await psSend('charge.success', { ...d, reference: 'r2' }); assert.equal(one(`select round(extract(epoch from max(period_end) - now()) / 86400) from public.subscriptions where user_id='${B.id}'`), '60'); clear(B);
  });
  await test('paystack: subscription in either order, renewal, failure, cancel', async () => {
    const cust = { customer_code: 'CUS_b', email: B.email }, created = { subscription_code: 'SUB_1', email_token: 'tok', plan: { plan_code: 'PLN_s' }, customer: cust, createdAt: new Date(Date.now() - 60000).toISOString() };
    await psSend('subscription.create', created); assert.equal(planOf(B), 'free', 'creation alone is not payment');
    const c = { status: 'success', reference: 's1', amount: 370000, currency: 'KES', paid_at: new Date().toISOString(), metadata: { user_id: B.id, plan: 'studio' }, customer: cust, plan: { plan_code: 'PLN_s' } };
    await psSend('charge.success', c); assert.equal(planOf(B), 'studio'); assert.equal(one(`select meta->>'subscription_code' from public.subscriptions where user_id='${B.id}'`), 'SUB_1');
    await psSend('charge.success', { ...c, reference: 's2', metadata: '', paid_at: new Date().toISOString() }); assert.equal(one(`select count(*) from public.subscriptions where user_id='${B.id}'`), '1');
    assert.match((await B.go('/api/billing/manage', { body: {} })).json.url, /paystack.test\/manage/);
    await psSend('invoice.payment_failed', { subscription: { subscription_code: 'SUB_1' }, customer: cust }); assert.equal(one(`select status from public.subscriptions where user_id='${B.id}'`), 'past_due');
    await psSend('subscription.not_renew', created); assert.equal(one(`select status from public.subscriptions where user_id='${B.id}'`), 'cancelled'); assert.equal(planOf(B), 'studio'); clear(B);
  });
  await test('paypal: bad signature, subscription, wrong plan, cancel, pass on return and by webhook once', async () => {
    const s = { id: 'I-1', status: 'ACTIVE', plan_id: 'P-c', custom_id: `${B.id}|creator`, billing_info: { last_payment: { amount: { currency_code: 'USD', value: '12.0' }, time: new Date().toISOString() } } }; mock.subs['I-1'] = s;
    const ev = { id: 'WH-1', event_type: 'BILLING.SUBSCRIPTION.ACTIVATED', resource: { id: 'I-1' } };
    mock.paypalValid = false; assert.equal((await ppSend(ev)).status, 400); mock.paypalValid = true; assert.equal((await ppSend(ev)).json.result, 'applied'); assert.equal(planOf(B), 'creator'); assert.equal((await ppSend(ev)).json.result, 'replay');
    assert.deepEqual((await B.go('/api/billing/manage', { body: {} })).json, { ok: true }); assert.ok(asked(/subscriptions\/I-1\/cancel/).length); assert.equal(planOf(B), 'creator'); clear(B);
    mock.subs['I-2'] = { ...s, id: 'I-2', plan_id: 'P-other' }; await ppSend({ ...ev, id: 'WH-2', resource: { id: 'I-2' } }); assert.equal(planOf(B), 'free');
    const cap = { id: 'CAP1', status: 'COMPLETED', custom_id: `${B.id}|studio`, amount: { currency_code: 'USD', value: '29.00' } }; mock.orders['O-1'] = { purchase_units: [{ payments: { captures: [cap] } }] };
    assert.match((await B.go('/api/billing/return/paypal?token=O-1&PayerID=x')).to, /paid=1/); assert.equal(planOf(B), 'studio'); assert.equal((await ppSend({ id: 'WH-3', event_type: 'PAYMENT.CAPTURE.COMPLETED', resource: cap })).json.result, 'replay');
    mock.orders['O-2'] = { purchase_units: [{ payments: { captures: [{ ...cap, id: 'CAP2', amount: { currency_code: 'USD', value: '1.00' } }] } }] }; clear(B); await B.go('/api/billing/return/paypal?token=O-2'); assert.equal(planOf(B), 'free');
  });

  // ---------- posting
  const cron = () => post('/api/cron/publish', '{}', { 'x-cron-secret': 'cron' }), connect = async (p, n, tamper) => { const r = await p.go(`/api/social/connect/${n}`), u = new URL(r.to); return [u, await p.go(`/api/social/callback/${n}?code=abc&state=${tamper ?? u.searchParams.get('state')}`)]; };
  const video = `${A.id}/${pa.id}/1.mp4`; await A.db.storage.from('exports').upload(video, Buffer.alloc(21_000_000, 1));
  let accounts = [];
  await test('connect: plan needed, state checked, tokens encrypted, limit kept', async () => {
    plan(A, null); assert.match((await A.go('/api/social/connect/instagram')).to, /note=upgrade/); plan(A, 'studio');
    assert.match((await connect(A, 'instagram', 'x.9999999999999.y'))[1].to, /try_again/);
    const st = new URL((await A.go('/api/social/connect/instagram')).to).searchParams.get('state'); plan(B, 'studio'); assert.match((await B.go(`/api/social/callback/instagram?code=a&state=${st}`)).to, /try_again/);
    for (const n of ['instagram', 'facebook', 'youtube', 'tiktok']) { const [u, r] = await connect(A, n); assert.match(r.to, /note=connected$/, `${n} ${r.to}`); if (n === 'tiktok' || n === 'youtube') assert.equal(u.searchParams.get('code_challenge_method'), 'S256'); }
    accounts = (await A.db.from('social_accounts').select('id,network,name')).data; assert.equal(accounts.length, 5); assert.ok(!/ig-long|fb-page|yt-r/.test(psql('select access_enc, refresh_enc from public.social_tokens')));
    plan(B, 'creator'); await connect(B, 'instagram'); assert.match((await connect(B, 'facebook'))[1].to, /connected_some/); assert.match((await connect(B, 'youtube'))[1].to, /full/);
  });
  const acc = (n) => accounts.find((a) => a.network === n).id, plus = (ms) => new Date(Date.now() + ms).toISOString(), row = (id) => JSON.parse(one(`select row_to_json(p) from public.posts p where id='${id}'`)), schedule = async (ids, o = {}) => A.go('/api/posts', { body: { projectId: pa.id, exportPath: video, caption: 'Hi', title: 'T', at: plus(-1000), accounts: ids, ...o } });
  await test('schedule: rejects other people, bad times and missing files; move and cancel work', async () => {
    const theirs = (await B.db.from('social_accounts').select('id')).data[0].id; assert.equal((await schedule([theirs])).status, 400); assert.equal((await schedule([acc('instagram')], { at: plus(-864e5) })).status, 400); assert.equal((await schedule([acc('instagram')], { exportPath: `${B.id}/1.mp4` })).status, 400); assert.equal((await schedule([acc('instagram')], { exportPath: `${A.id}/none.mp4` })).status, 400);
    const { ids } = (await schedule([acc('instagram')], { at: plus(36e5) })).json; assert.equal((await cron()).json.claimed, 0);
    assert.equal((await B.go(`/api/posts?id=${ids[0]}`, { method: 'DELETE' })).status, 400); assert.equal((await A.go('/api/posts', { method: 'PATCH', body: { id: ids[0], at: plus(72e5) } })).status, 200); assert.equal((await A.go(`/api/posts?id=${ids[0]}`, { method: 'DELETE' })).status, 200);
  });
  await test('publish: all four networks', async () => {
    assert.equal((await post('/api/cron/publish', '{}', { 'x-cron-secret': 'no' })).status, 401);
    mock.igStatus = ['IN_PROGRESS', 'FINISHED']; const { ids } = (await schedule(['instagram', 'facebook', 'youtube', 'tiktok'].map(acc))).json; assert.equal(ids.length, 4);
    const [r] = await Promise.all([cron(), cron()]); const got = Object.fromEntries(ids.map((i) => [row(i).network, row(i)])); for (const p of Object.values(got)) assert.equal(p.status, 'posted', `${p.network}: ${p.error} ${JSON.stringify(r.json)}`);
    assert.equal(got.instagram.url, 'https://www.instagram.com/reel/abc/'); assert.equal(got.youtube.url, 'https://youtu.be/vid9'); assert.equal(got.facebook.url, 'https://www.facebook.com/reel/v1/');
    assert.equal(asked(/media_publish/).length, 1, 'two cron calls at once still post once'); assert.equal(mock.uploads.tt, 21_000_000); const i = asked(/video\/init/)[0].data; assert.equal(i.source_info.total_chunk_count, 2); assert.equal(i.post_info.privacy_level, 'SELF_ONLY');
  });
  await test('publish: retry with a wait, then success; gives up after three; lasts across runs', async () => {
    const due = (id) => psql(`update public.posts set next_try = now() where id='${id}'`); mock.igStatus = ['FINISHED']; mock.igFail = 1;
    const [id] = (await schedule([acc('instagram')])).json.ids; await cron(); let p = row(id); assert.equal(p.status, 'scheduled'); assert.equal(p.attempts, 1); assert.ok(p.error); assert.equal((await cron()).json.claimed, 0); due(id); await cron(); assert.equal(row(id).status, 'posted');
    mock.igFail = 9; const [x] = (await schedule([acc('instagram')])).json.ids; for (let i = 0; i < 4; i++) { due(x); await cron(); } p = row(x); assert.equal(p.status, 'failed'); assert.equal(p.attempts, 3); mock.igFail = 0;
    const before = asked(/178\/media$/).length; const [y] = (await schedule([acc('instagram')])).json.ids; psql(`update public.posts set status='publishing', claimed_at=now() - interval '10 minutes', state='{"container":"c1"}' where id='${y}'`); mock.igStatus = ['PUBLISHED']; const pubs = asked(/media_publish/).length; await cron(); assert.equal(row(y).status, 'posted'); assert.equal(asked(/178\/media$/).length, before); assert.equal(asked(/media_publish/).length, pubs, 'not posted twice');
  });
  await test('publish: an ended plan stops posts; tokens refresh', async () => {
    psql(`update public.social_tokens set expires_at = now() where account_id='${acc('youtube')}'`); const [id] = (await schedule([acc('youtube')])).json.ids; await cron(); assert.equal(row(id).status, 'posted'); assert.ok(asked(/^POST \/token/).some((c) => c.data.grant_type === 'refresh_token'));
    const [z] = (await schedule([acc('instagram')])).json.ids; plan(A, null); await cron(); assert.equal(row(z).status, 'failed'); plan(A, 'studio');
  });

  // ---------- connector
  const rpc = (token, method, params = {}) => post('/api/mcp', JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }), { 'content-type': 'application/json', accept: 'application/json, text/event-stream', ...(token ? { authorization: `Bearer ${token}` } : {}) }), tool = async (t, name, args = {}) => (await rpc(t, 'tools/call', { name, arguments: args })).json.result;
  await test('connector: sign-in needed, list, read, edit, other people hidden, render queued', async () => {
    const no = await rpc(null, 'tools/list'); assert.equal(no.status, 401); assert.match(no.headers.get('www-authenticate'), /oauth-protected-resource/); assert.equal((await rpc(ANON, 'tools/list')).status, 401);
    assert.equal((await fetch(`${SITE}/.well-known/oauth-protected-resource`).then((r) => r.json())).authorization_servers[0], `${GATE}/auth/v1`);
    assert.deepEqual((await rpc(A.token, 'tools/list')).json.result.tools.map((t) => t.name).sort(), ['edit_project', 'get_project', 'get_render', 'list_catalogue', 'list_projects', 'render_project']);
    assert.match((await tool(A.token, 'list_projects')).content[0].text, new RegExp(pa.id)); assert.match((await tool(A.token, 'get_project', { id: pa.id })).content[0].text, /Hello/); assert.ok((await tool(B.token, 'get_project', { id: pa.id })).isError);
    const e = await tool(A.token, 'edit_project', { id: pa.id, ops: [{ op: 'title', value: 'New name' }, { op: 'remove_words', ids: ['w2'] }] }); assert.ok(!e.isError, JSON.stringify(e)); assert.equal((await A.db.from('projects').select('title').eq('id', pa.id).single()).data.title, 'New name');
    const own = await mk(B); assert.match((await tool(B.token, 'edit_project', { id: own.id, ops: [{ op: 'title', value: 'x' }] })).content[0].text, /Studio/);
    const q = await tool(A.token, 'render_project', { id: pa.id }); assert.match(q.content[0].text, /Queued/); assert.match((await tool(A.token, 'get_render', { id: /id ([0-9a-f-]{36})/.exec(q.content[0].text)[1] })).content[0].text, /queued/);
  });

  // ---------- pages, housekeeping, leaving
  await test('pages: open when signed in, send others to sign in, safe next', async () => {
    for (const p of ['/app', '/app/styles', '/app/schedule', '/app/settings']) { const r = await A.go(p); assert.equal(r.status, 200, `${p} ${r.status}`); assert.ok(!/Application error|Something went wrong/.test(r.text), p); }
    assert.match((await fetch(`${SITE}/app`, { redirect: 'manual' })).headers.get('location') ?? '', /login/); assert.equal((await fetch(`${SITE}/login`)).status, 200); assert.equal((await A.go('/login?next=//evil.example')).to, '/app'); assert.equal((await A.go('/login?next=/%5Cevil.example')).to, '/app');
    assert.match((await fetch(`${SITE}/auth/callback?code=bad&next=https://evil.example`, { redirect: 'manual' })).headers.get('location'), /^http:\/\/localhost:3102\/login\?error=link&next=%2Fapp$/);
  });
  await test('cleanup: only footage of projects untouched for 60 days', async () => {
    const old = await mk(A); await A.db.storage.from('media').upload(`${A.id}/${old.id}/s.mp4`, Buffer.from('x')); psql(`alter table public.projects disable trigger touch; update public.projects set updated_at = now() - interval '61 days' where id='${old.id}'; alter table public.projects enable trigger touch;`);
    const r = await post('/api/cron/cleanup', '{}', { 'x-cron-secret': 'cron' }); assert.deepEqual(r.json, { projects: 1, files: 1 }); assert.ok(files.has(`media/${A.id}/${pa.id}/s1.mp4`)); assert.equal((await post('/api/cron/cleanup', '{}', { 'x-cron-secret': 'cron' })).json.projects, 0);
  });
  await test('account: export holds own data only, delete stops payment and removes everything', async () => {
    const x = await A.go('/api/account/export'); assert.ok(x.json.projects.length); assert.ok(!x.text.includes(B.id)); assert.ok(!/access_enc|email_token/.test(x.text));
    psql(`insert into public.subscriptions (user_id, provider, external_id, customer_id, plan, period_end) values ('${A.id}', 'stripe', 'sub_del', 'cus', 'studio', now() + interval '9 days'); delete from public.subscriptions where provider='manual' and user_id='${A.id}'`);
    assert.equal((await A.go('/api/account/delete', { body: { confirm: 'no' } })).status, 400); const r = await A.go('/api/account/delete', { body: { confirm: A.email } }); assert.equal(r.status, 200, r.text);
    assert.equal(asked(/POST \/v1\/subscriptions\/sub_del/).at(-1).data.cancel_at_period_end, 'true'); assert.equal(one(`select count(*) from public.projects where user_id='${A.id}'`), '0'); assert.equal(one(`select count(*) from auth.users where id='${A.id}'`), '0'); assert.ok(![...files.keys()].some((k) => k.includes(A.id)));
  });
  console.log(`\n${pass} passed, ${failed.length} failed${failed.length ? `: ${failed.join(' | ')}` : ''}`);
  if (failed.length || process.env.LOG) console.log(site.log().split('\n').filter((l) => /suku\]|rror/.test(l)).slice(-30).join('\n'));
  if (process.env.KEEP) { console.log(`Open ${SITE}/login as brian@example.com / password-123. Ctrl+C stops everything.`); await new Promise((r) => process.once('SIGINT', r).once('SIGTERM', r)); }
} catch (e) { console.error(e.stderr?.toString() ?? e); failed.push('setup'); }
stopAll(); process.exit(failed.length ? 1 : 0);
