// A real Postgres, GoTrue and PostgREST on this machine, plus stand-ins for storage and every outside service.
import { execFileSync, spawn } from 'node:child_process';
import { createHmac, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import path from 'node:path';

export const ROOT = path.resolve(import.meta.dirname, '../..'), BIN = process.env.SUPABASE_BIN || '/home/claude/lab/bin', PG = process.env.PG_BIN || '/usr/lib/postgresql/16/bin';
export const JWT = 'local-test-secret-with-at-least-32-characters', PORT = { pg: 5544, auth: 9999, rest: 3301, gate: 54321, mock: 54400, site: 3102 };
const b64 = (o) => Buffer.from(typeof o === 'string' ? o : JSON.stringify(o)).toString('base64url');
export const jwt = (claims) => { const h = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ iss: 'local', exp: Math.floor(Date.now() / 1000) + 86400, ...claims })}`; return `${h}.${createHmac('sha256', JWT).update(h).digest('base64url')}`; };
export const ANON = jwt({ role: 'anon' }), SERVICE = jwt({ role: 'service_role' });
const kids = [], servers = [];
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export async function until(fn, what, ms = 60000) { const end = Date.now() + ms; for (;;) { try { const v = await fn(); if (v) return v; } catch { /* not yet */ } if (Date.now() > end) throw new Error(`timed out: ${what}`); await sleep(200); } }
function run(cmd, args, env, log, opts = {}) { const p = spawn(cmd, args, { env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'], detached: true, ...opts }); let out = ''; for (const s of [p.stdout, p.stderr]) s.on('data', (d) => { out += d; if (out.length > 400000) out = out.slice(-200000); }); kids.push(p); return { p, log: () => out }; }

let dir;
export const psql = (sql, db = 'postgres') => execFileSync(`${PG}/psql`, ['-h', '127.0.0.1', '-p', String(PORT.pg), '-U', 'postgres', '-d', db, '-v', 'ON_ERROR_STOP=1', '-At', '-F', '|'], { input: sql, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] }).trim();
export async function startDb() {
  dir = mkdtempSync('/tmp/suku-pg-'); execFileSync('chown', ['-R', 'postgres', dir]);
  const asPg = (c) => execFileSync('su', ['postgres', '-s', '/bin/sh', '-c', c], { cwd: dir, stdio: ['ignore', 'ignore', 'pipe'] });
  asPg(`${PG}/initdb -D ${dir}/data -A trust -U postgres`);
  asPg(`${PG}/pg_ctl -D ${dir}/data -o "-p ${PORT.pg} -k ${dir} -c listen_addresses=127.0.0.1" -l ${dir}/log -w start`);
  psql(`create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
    create role authenticator login noinherit; grant anon, authenticated, service_role to authenticator;
    create role supabase_auth_admin login createrole; create schema auth authorization supabase_auth_admin; grant create on database postgres to supabase_auth_admin;
    alter role supabase_auth_admin set search_path = auth; grant usage on schema auth to anon, authenticated, service_role;
    create extension if not exists "uuid-ossp"; create extension if not exists pgcrypto;
    create schema storage; grant usage on schema storage to anon, authenticated, service_role;
    create table storage.buckets (id text primary key, name text, public boolean default false);
    create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text references storage.buckets, name text, metadata jsonb, created_at timestamptz default now(), unique (bucket_id, name));
    alter table storage.objects enable row level security; grant all on storage.objects to authenticated, service_role, anon;
    create function storage.foldername(name text) returns text[] language sql immutable as $$ select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1] $$;`);
  const authEnv = { GOTRUE_DB_DRIVER: 'postgres', GOTRUE_DB_DATABASE_URL: `postgres://supabase_auth_admin@127.0.0.1:${PORT.pg}/postgres?sslmode=disable`, DATABASE_URL: `postgres://supabase_auth_admin@127.0.0.1:${PORT.pg}/postgres?sslmode=disable`, GOTRUE_DB_MIGRATIONS_PATH: `${BIN}/migrations`,
    GOTRUE_API_HOST: '127.0.0.1', PORT: String(PORT.auth), GOTRUE_API_PORT: String(PORT.auth), API_EXTERNAL_URL: `http://localhost:${PORT.gate}/auth/v1`, GOTRUE_SITE_URL: `http://localhost:${PORT.site}`, GOTRUE_URI_ALLOW_LIST: `http://localhost:${PORT.site}/**`,
    GOTRUE_JWT_SECRET: JWT, GOTRUE_JWT_EXP: '3600', GOTRUE_JWT_AUD: 'authenticated', GOTRUE_JWT_DEFAULT_GROUP_NAME: 'authenticated', GOTRUE_JWT_ADMIN_ROLES: 'service_role', GOTRUE_DISABLE_SIGNUP: 'false', GOTRUE_EXTERNAL_EMAIL_ENABLED: 'true', GOTRUE_MAILER_AUTOCONFIRM: 'true', GOTRUE_LOG_LEVEL: 'error' };
  execFileSync(`${BIN}/auth`, ['migrate'], { env: { ...process.env, ...authEnv }, cwd: BIN, stdio: 'pipe' });
  psql(readFileSync(`${ROOT}/supabase/migrations/0001_init.sql`, 'utf8'));
  const auth = run(`${BIN}/auth`, ['serve'], authEnv, 'auth', { cwd: BIN });
  const rest = run(`${BIN}/postgrest`, [], { PGRST_DB_URI: `postgres://authenticator@127.0.0.1:${PORT.pg}/postgres`, PGRST_DB_SCHEMAS: 'public,storage', PGRST_DB_ANON_ROLE: 'anon', PGRST_JWT_SECRET: JWT, PGRST_SERVER_PORT: String(PORT.rest), PGRST_SERVER_HOST: '127.0.0.1' }, 'rest');
  await until(async () => (await fetch(`http://127.0.0.1:${PORT.auth}/health`)).ok, 'gotrue').catch((e) => { console.error(auth.log()); throw e; });
  await until(async () => (await fetch(`http://127.0.0.1:${PORT.rest}/`)).ok, 'postgrest').catch((e) => { console.error(rest.log()); throw e; });
}
const read = (req) => new Promise((r) => { const c = []; req.on('data', (d) => c.push(d)); req.on('end', () => r(Buffer.concat(c))); });
const listen = (port, fn) => new Promise((r) => { const s = http.createServer((q, a) => fn(q, a).catch((e) => { console.error('stub', q.url, e); a.writeHead(500); a.end('{}'); })); servers.push(s); s.listen(port, () => r(s)); });
const send = (res, code, o, h = {}) => { const b = Buffer.isBuffer(o) ? o : Buffer.from(JSON.stringify(o)); res.writeHead(code, { 'content-type': 'application/json', 'content-length': b.length, ...h }); res.end(b); };

/** Bytes live here; who may touch them is decided by the real policies on storage.objects. */
export const files = new Map();
export async function startGateway() {
  const cors = (q) => ({ 'access-control-allow-origin': q.headers.origin ?? '*', 'access-control-allow-headers': q.headers['access-control-request-headers'] ?? '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': '*' });
  await listen(PORT.gate, async (req, res) => {
    if (req.method === 'OPTIONS') { res.writeHead(204, cors(req)); return res.end(); }
    const body = await read(req), u = new URL(req.url, 'http://x'), auth = req.headers.authorization ?? `Bearer ${req.headers.apikey ?? ANON}`;
    for (const [k, v] of Object.entries(cors(req))) res.setHeader(k, v);
    if (!u.pathname.startsWith('/storage/v1')) {
      const [prefix, port] = u.pathname.startsWith('/auth/v1') ? ['/auth/v1', PORT.auth] : ['/rest/v1', PORT.rest], h = { ...req.headers, authorization: auth }; delete h.host; delete h['content-length']; delete h.connection;
      const r = await fetch(`http://127.0.0.1:${port}${req.url.slice(prefix.length)}`, { method: req.method, headers: h, body: ['GET', 'HEAD'].includes(req.method) ? undefined : body, redirect: 'manual' });
      const out = Buffer.from(await r.arrayBuffer()), rh = Object.fromEntries([...r.headers].filter(([k]) => !/^(content-encoding|transfer-encoding|content-length|connection|access-control)/.test(k)));
      res.writeHead(r.status, req.method === 'HEAD' ? rh : { ...rh, ...(r.status === 204 ? {} : { 'content-length': out.length }) }); return res.end(req.method === 'HEAD' ? undefined : out);
    }
    const p = decodeURIComponent(u.pathname.slice('/storage/v1'.length)), json = () => JSON.parse(body.toString() || '{}');
    const rows = (method, q, data) => fetch(`http://127.0.0.1:${PORT.rest}/objects${q}`, { method, headers: { authorization: auth, 'content-type': 'application/json', 'accept-profile': 'storage', 'content-profile': 'storage', prefer: `return=representation${method === 'POST' ? ',resolution=merge-duplicates' : ''}` }, body: data && JSON.stringify(data) }).then(async (r) => ({ ok: r.ok, data: await r.json().catch(() => []) }));
    const eq = (b, n) => `?bucket_id=eq.${b}&name=eq.${encodeURIComponent(n)}`, no = (code, m) => send(res, code, { statusCode: String(code), error: m, message: m });
    let m;
    if ((m = /^\/object\/(upload\/)?sign\/([^/]+)\/(.+)$/.exec(p))) {
      const key = `${m[2]}/${m[3]}`, tok = createHmac('sha256', JWT).update(`${m[1] ?? ''}${key}`).digest('hex');
      if (req.method === 'POST') { if (!m[1] && !(await rows('GET', eq(m[2], m[3]))).data.length) return no(400, 'Object not found'); return send(res, 200, m[1] ? { url: `/object/upload/sign/${key}?token=${tok}`, token: tok } : { signedURL: `/object/sign/${key}?token=${tok}` }); }
      if (u.searchParams.get('token') !== tok) return no(400, 'bad token');
      if (req.method === 'PUT') { files.set(key, body); psql(`insert into storage.objects (bucket_id, name, metadata) values ('${m[2]}', '${m[3]}', '{"size": ${body.length}}') on conflict (bucket_id, name) do nothing`); return send(res, 200, { Key: key }); }
      const f = files.get(key); if (!f) return no(404, 'gone');
      const g = /bytes=(\d+)-(\d*)/.exec(req.headers.range ?? ''); if (!g) return send(res, 200, f, { 'content-type': 'video/mp4' });
      const a = +g[1], b = Math.min(g[2] ? +g[2] : f.length - 1, f.length - 1); return send(res, 206, f.subarray(a, b + 1), { 'content-type': 'video/mp4', 'content-range': `bytes ${a}-${b}/${f.length}` });
    }
    if ((m = /^\/object\/list\/([^/]+)$/.exec(p))) { const o = json(), pre = o.prefix ? `${o.prefix.replace(/\/$/, '')}/` : '', all = (await rows('GET', `?bucket_id=eq.${m[1]}&order=name`)).data.filter((r) => r.name.startsWith(pre)), seen = new Map();
      for (const r of all) { const rest = r.name.slice(pre.length), cut = rest.indexOf('/'); if (cut > 0) seen.set(rest.slice(0, cut), { name: rest.slice(0, cut), id: null, metadata: null }); else if (!o.search || rest.includes(o.search)) seen.set(rest, { name: rest, id: r.id, metadata: r.metadata }); }
      return send(res, 200, [...seen.values()].slice(o.offset ?? 0, (o.offset ?? 0) + (o.limit ?? 100))); }
    if (p === '/object/copy') { const o = json(), from = await rows('GET', eq(o.bucketId, o.sourceKey)), f = files.get(`${o.bucketId}/${o.sourceKey}`); if (!from.data.length || !f) return no(404, 'Object not found'); if (!(await rows('POST', '', { bucket_id: o.bucketId, name: o.destinationKey, metadata: { size: f.length } })).ok) return no(403, 'new row violates row-level security policy'); files.set(`${o.bucketId}/${o.destinationKey}`, f); return send(res, 200, { Key: o.destinationKey }); }
    if (req.method === 'DELETE' && (m = /^\/object\/([^/]+)$/.exec(p))) { const gone = []; for (const n of json().prefixes) { const r = await rows('DELETE', eq(m[1], n)); if (r.data.length) { files.delete(`${m[1]}/${n}`); gone.push(r.data[0]); } } return send(res, 200, gone); }
    if ((m = /^\/object\/([^/]+)\/(.+)$/.exec(p)) && ['POST', 'PUT'].includes(req.method)) { const r = await rows('POST', '?on_conflict=bucket_id,name', { bucket_id: m[1], name: m[2], metadata: { size: body.length } }); if (!r.ok) return no(403, 'new row violates row-level security policy'); files.set(`${m[1]}/${m[2]}`, body); return send(res, 200, { Key: `${m[1]}/${m[2]}`, Id: randomUUID() }); }
    no(404, 'no such route');
  });
}
/** Each outside service, answering in the shape its documentation gives. `mock` holds the knobs and what was asked. */
export const mock = { calls: [], subs: {}, orders: {}, chat: null, stt: null, igStatus: ['FINISHED'], igFail: 0, ytRange: null, ttPrivacy: ['PUBLIC_TO_EVERYONE', 'SELF_ONLY'], ttStatus: ['PUBLISH_COMPLETE'], psVerify: null, uploads: {}, paypalValid: true };
export const asked = (re) => mock.calls.filter((c) => re.test(`${c.method} ${c.url}`));
export async function startMock() {
  const base = `http://localhost:${PORT.mock}`;
  await listen(PORT.mock, async (req, res) => {
    const raw = await read(req), url = req.url, type = req.headers['content-type'] ?? '', text = type.includes('video') ? '' : raw.toString();
    const data = type.includes('json') ? JSON.parse(text || '{}') : type.includes('urlencoded') ? Object.fromEntries(new URLSearchParams(text)) : text;
    mock.calls.push({ method: req.method, url, headers: req.headers, data, size: raw.length });
    const is = (m, re) => req.method === m && re.test(url), j = (o, c = 200, h) => send(res, c, o, h);
    if (is('POST', /^\/v1\/speech-to-text/)) return mock.stt ? j(...mock.stt) : j({ language_code: 'eng', audio_duration_secs: 60, words: [{ text: 'Hello', start: 0, end: 0.4, type: 'word' }, { text: ' ', start: 0.4, end: 0.5, type: 'spacing' }, { text: 'there', start: 0.5, end: 1, type: 'word' }] });
    if (is('POST', /^\/v1\/messages/)) return mock.chat ? j(...mock.chat(data)) : j({ error: {} }, 500);
    // Stripe
    if (is('POST', /^\/v1\/checkout\/sessions/)) return j({ id: 'cs_1', object: 'checkout.session', url: 'https://checkout.stripe.test/cs_1' });
    if (is('GET', /^\/v1\/subscriptions\//)) return j(mock.subs[url.split('/').pop().split('?')[0]] ?? { error: { message: 'none' } }, mock.subs[url.split('/').pop().split('?')[0]] ? 200 : 404);
    if (is('POST', /^\/v1\/subscriptions\//)) return j({ id: 'x', object: 'subscription' });
    if (is('POST', /^\/v1\/billing_portal/)) return j({ url: 'https://billing.stripe.test/p' });
    // Paystack
    if (is('POST', /^\/transaction\/initialize/)) return j({ status: true, data: { authorization_url: 'https://checkout.paystack.test/abc', reference: 'ref' } });
    if (is('GET', /^\/transaction\/verify/)) return j({ status: true, data: mock.psVerify });
    if (is('GET', /^\/subscription\/.+manage/)) return j({ status: true, data: { link: 'https://paystack.test/manage' } });
    if (is('POST', /^\/subscription\/disable/)) return j({ status: true });
    // PayPal
    if (is('POST', /^\/v1\/oauth2\/token/)) return j({ access_token: 'pp-token', expires_in: 32400 });
    if (is('POST', /^\/v1\/notifications\/verify/)) return j({ verification_status: mock.paypalValid ? 'SUCCESS' : 'FAILURE' });
    if (is('POST', /^\/v1\/billing\/subscriptions$/)) return j({ id: 'I-1', links: [{ rel: 'approve', href: 'https://paypal.test/approve/sub' }] }, 201);
    if (is('POST', /^\/v1\/billing\/subscriptions\/.+\/cancel/)) { res.writeHead(204); return res.end(); }
    if (is('GET', /^\/v1\/billing\/subscriptions\//)) return j(mock.subs[url.split('/').pop()] ?? {}, mock.subs[url.split('/').pop()] ? 200 : 404);
    if (is('POST', /^\/v2\/checkout\/orders$/)) return j({ id: 'O-1', links: [{ rel: 'approve', href: 'https://paypal.test/approve/order' }] }, 201);
    if (is('POST', /^\/v2\/checkout\/orders\/.+\/capture/)) { const o = mock.orders[url.split('/')[4]]; return o ? j(o, 201) : j({}, 404); }
    // Instagram
    if (is('POST', /^\/oauth\/access_token/)) return j({ data: [{ access_token: 'ig-short', user_id: '178' }] });
    if (is('GET', /^\/access_token/)) return j({ access_token: 'ig-long', expires_in: 5184000 });
    if (is('GET', /^\/refresh_access_token/)) return j({ access_token: 'ig-refreshed', expires_in: 5184000 });
    if (is('GET', /\/me\?fields=user_id/)) return j({ user_id: '178', username: 'maker', profile_picture_url: null });
    if (is('POST', /\/178\/media$/)) { if (mock.igFail > 0) { mock.igFail--; return j({ error: { message: 'Please retry', code: 2, is_transient: true } }, 500); } return j({ id: 'c1' }); }
    if (is('GET', /\/c1\?fields=status_code/)) return j({ status_code: mock.igStatus.length > 1 ? mock.igStatus.shift() : mock.igStatus[0] });
    if (is('POST', /\/178\/media_publish$/)) return j({ id: 'm1' });
    if (is('GET', /\/m1\?fields=permalink/)) return j({ permalink: 'https://www.instagram.com/reel/abc/' });
    // Facebook
    if (is('GET', /\/oauth\/access_token\?/)) return j({ access_token: 'fb-user' });
    if (is('GET', /\/me\/accounts/)) return j({ data: [{ id: '55', name: 'My Page', access_token: 'fb-page' }, { id: '56', name: 'Other', access_token: 'fb-page2' }] });
    if (is('POST', /\/55\/video_reels/)) return j(data.upload_phase === 'start' ? { video_id: 'v1', upload_url: `${base}/rupload/v1` } : { success: true });
    if (is('POST', /^\/rupload\/v1/)) return j({ success: true });
    if (is('GET', /\/v1\?fields=status/)) return j({ status: { video_status: 'ready', publishing_phase: { status: asked(/POST .*55\/video_reels/).some((c) => c.data.upload_phase === 'finish') ? 'complete' : 'not_started' } }, permalink_url: '/reel/v1/' });
    // Google
    if (is('POST', /^\/token/)) return j(data.grant_type === 'refresh_token' ? { access_token: 'yt-new', expires_in: 3600 } : { access_token: 'yt', refresh_token: 'yt-r', expires_in: 3600 });
    if (is('GET', /^\/youtube\/v3\/channels/)) return j({ items: [{ id: 'UC1', snippet: { title: 'My channel' } }] });
    if (is('POST', /^\/upload\/youtube/)) { mock.uploads.yt = { total: +req.headers['x-upload-content-length'], got: 0 }; return j({}, 200, { location: `${base}/yt-session` }); }
    if (is('PUT', /^\/yt-session/)) { const s = mock.uploads.yt, r = req.headers['content-range']; if (!r.includes('*/')) s.got = +/-(\d+)\//.exec(r)[1] + 1; if (s.got >= s.total) return j({ id: 'vid9' }); res.writeHead(308, s.got ? { range: `bytes=0-${s.got - 1}` } : {}); return res.end(); }
    // TikTok
    if (is('POST', /^\/v2\/oauth\/token/)) return j({ access_token: 'tt', refresh_token: 'tt-r', open_id: 'open1', expires_in: 86400 });
    if (is('GET', /^\/v2\/user\/info/)) return j({ data: { user: { open_id: 'open1', display_name: 'Maker' } }, error: { code: 'ok' } });
    if (is('POST', /creator_info/)) return j({ data: { creator_nickname: 'Maker', privacy_level_options: mock.ttPrivacy, comment_disabled: false }, error: { code: 'ok' } });
    if (is('POST', /video\/init/)) { mock.uploads.tt = 0; return j({ data: { publish_id: 'p1', upload_url: `${base}/tt-upload` }, error: { code: 'ok' } }); }
    if (is('PUT', /^\/tt-upload/)) { mock.uploads.tt += raw.length; return j({}, 201); }
    if (is('POST', /status\/fetch/)) return j({ data: { status: mock.ttStatus.length > 1 ? mock.ttStatus.shift() : mock.ttStatus[0] }, error: { code: 'ok' } });
    console.error('mock has no answer for', req.method, url); j({}, 404);
  });
}
export const siteEnv = (more = {}) => { const M = `http://localhost:${PORT.mock}`; return { NEXT_PUBLIC_SUPABASE_URL: `http://localhost:${PORT.gate}`, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: ANON, SUPABASE_SECRET_KEY: SERVICE, NEXT_PUBLIC_SITE_URL: `http://localhost:${PORT.site}`,
  ELEVENLABS_API_KEY: 'x', ELEVENLABS_BASE_URL: M, ANTHROPIC_API_KEY: 'x', ANTHROPIC_BASE_URL: M, STRIPE_SECRET_KEY: 'sk_test_x', STRIPE_WEBHOOK_SECRET: 'whsec_test', STRIPE_BASE_URL: M,
  PAYSTACK_SECRET_KEY: 'ps_secret', PAYSTACK_BASE_URL: M, PAYSTACK_PLAN_CREATOR: 'PLN_c', PAYSTACK_PLAN_STUDIO: 'PLN_s', PAYPAL_BASE_URL: M, PAYPAL_CLIENT_ID: 'a', PAYPAL_CLIENT_SECRET: 'b', PAYPAL_WEBHOOK_ID: 'wh', PAYPAL_PLAN_CREATOR: 'P-c', PAYPAL_PLAN_STUDIO: 'P-s',
  TOKEN_KEY: Buffer.alloc(32, 7).toString('base64'), CRON_SECRET: 'cron', INSTAGRAM_APP_ID: '1', INSTAGRAM_APP_SECRET: 's', INSTAGRAM_BASE_URL: M, FACEBOOK_APP_ID: '1', FACEBOOK_APP_SECRET: 's', FACEBOOK_BASE_URL: M, GOOGLE_CLIENT_ID: '1', GOOGLE_CLIENT_SECRET: 's', GOOGLE_BASE_URL: M,
  TIKTOK_CLIENT_KEY: '1', TIKTOK_CLIENT_SECRET: 's', TIKTOK_BASE_URL: M, PUBLISH_POLL_MS: '50', RENDER_WORKER: '1', NEXT_TELEMETRY_DISABLED: '1', ...more }; };
/** Runs the site from a copy, so it never fights another dev server over .next. */
export async function startSite(more, port = PORT.site, work = process.env.WORK_DIR || '/home/claude/suku-be') {
  mkdirSync(work, { recursive: true });
  for (const f of readdirSync(ROOT)) if (!['node_modules', '.next', '.git', 'next-env.d.ts'].includes(f)) { execFileSync('rm', ['-rf', `${work}/${f}`]); execFileSync('cp', ['-a', `${ROOT}/${f}`, `${work}/`]); }
  if (!existsSync(`${work}/node_modules`)) execFileSync('cp', ['-al', `${ROOT}/node_modules`, `${work}/node_modules`]);
  const s = run(process.execPath, ['node_modules/next/dist/bin/next', 'dev', '-p', String(port)], siteEnv(more), 'site', { cwd: work });
  await until(async () => (await fetch(`http://localhost:${port}/api/me`)).ok, 'next dev', 120000).catch((e) => { console.error(s.log()); throw e; });
  return s;
}
export function stopAll() {
  for (const k of kids) try { process.kill(-k.pid, 'SIGTERM'); } catch { /* already gone */ }
  for (const s of servers) { s.closeAllConnections(); s.close(); }
  if (dir) { try { execFileSync('su', ['postgres', '-s', '/bin/sh', '-c', `${PG}/pg_ctl -D ${dir}/data -m immediate stop`], { stdio: 'ignore' }); } catch { /* already gone */ } execFileSync('rm', ['-rf', dir]); }
}
