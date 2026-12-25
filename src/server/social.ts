import 'server-only';
import { createHash } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { PLANS } from '@/lib/plans';
import { NETWORKS, siteUrl, type Network } from './env';
import { call, ok, requireAdmin } from './http';
import { open, seal } from './crypto';
import { planOf } from './usage';

const e = process.env;
const IG = () => e.INSTAGRAM_BASE_URL || 'https://graph.instagram.com', IGA = () => e.INSTAGRAM_BASE_URL || 'https://api.instagram.com';
const VER = () => e.META_GRAPH_VERSION || 'v24.0';
const FB = () => `${e.FACEBOOK_BASE_URL || 'https://graph.facebook.com'}/${VER()}`;
const GO = () => e.GOOGLE_BASE_URL || 'https://oauth2.googleapis.com', YT = () => e.GOOGLE_BASE_URL || 'https://www.googleapis.com';
const TT = () => e.TIKTOK_BASE_URL || 'https://open.tiktokapis.com';
export const isNetwork = (n: string): n is Network => n in NETWORKS;
export const callbackUrl = (n: Network) => `${siteUrl()}/api/social/callback/${n}`;
const form = (o: Record<string, string>) => ({ method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(o).toString() });
const inSecs = (s: unknown) => (Number(s) ? new Date(Date.now() + Number(s) * 1000).toISOString() : null);

/** permanent: trying again cannot help. reconnect: the person has to sign in to the network again. */
export class PostError extends Error { constructor(message: string, public kind: 'retry' | 'permanent' | 'reconnect' = 'retry') { super(message); } }

// ---------------------------------------------------------------- connecting
export function authUrl(n: Network, state: string, verifier: string) {
  const id = NETWORKS[n].id!, redirect_uri = callbackUrl(n);
  const q = (o: Record<string, string>) => new URLSearchParams(o).toString();
  if (n === 'instagram') return `https://www.instagram.com/oauth/authorize?${q({ client_id: id, redirect_uri, response_type: 'code', state, scope: 'instagram_business_basic,instagram_business_content_publish' })}`;
  if (n === 'facebook') return `https://www.facebook.com/${VER()}/dialog/oauth?${q({ client_id: id, redirect_uri, response_type: 'code', state, scope: 'pages_show_list,pages_read_engagement,pages_manage_posts' })}`;
  const challenge = createHash('sha256').update(verifier).digest('base64url');
  if (n === 'youtube') return `https://accounts.google.com/o/oauth2/v2/auth?${q({ client_id: id, redirect_uri, response_type: 'code', state, access_type: 'offline', prompt: 'consent', scope: 'https://www.googleapis.com/auth/youtube.upload https://www.googleapis.com/auth/youtube.readonly', code_challenge: challenge, code_challenge_method: 'S256' })}`;
  return `https://www.tiktok.com/v2/auth/authorize/?${q({ client_key: id, redirect_uri, response_type: 'code', state, scope: 'user.info.basic,video.publish', code_challenge: challenge, code_challenge_method: 'S256' })}`;
}
type Found = { external_id: string; name: string; avatar?: string | null; access: string; refresh?: string | null; expires_at?: string | null };
const need = (r: { ok: boolean; json: any }, what: string) => { if (!r.ok || r.json?.error_type || (r.json?.error && r.json.error.code !== 'ok')) throw new PostError(what, 'permanent'); return r.json; };

export async function exchange(n: Network, code: string, verifier: string): Promise<Found[]> {
  const { id, secret } = NETWORKS[n] as { id: string; secret: string }, redirect_uri = callbackUrl(n);
  if (n === 'instagram') {
    const s = need(await call(`${IGA()}/oauth/access_token`, form({ client_id: id, client_secret: secret, grant_type: 'authorization_code', redirect_uri, code })), 'Instagram did not accept the sign-in.');
    const short = (s.data?.[0] ?? s).access_token;
    const l = need(await call(`${IG()}/access_token?${new URLSearchParams({ grant_type: 'ig_exchange_token', client_secret: secret, access_token: short })}`), 'Instagram did not give us lasting access.');
    const me = need(await call(`${IG()}/${VER()}/me?${new URLSearchParams({ fields: 'user_id,username,profile_picture_url', access_token: l.access_token })}`), 'Instagram did not share the account name.');
    return [{ external_id: String(me.user_id ?? me.id), name: `@${me.username}`, avatar: me.profile_picture_url, access: l.access_token, expires_at: inSecs(l.expires_in) }];
  }
  if (n === 'facebook') {
    const s = need(await call(`${FB()}/oauth/access_token?${new URLSearchParams({ client_id: id, client_secret: secret, redirect_uri, code })}`), 'Facebook did not accept the sign-in.');
    const l = need(await call(`${FB()}/oauth/access_token?${new URLSearchParams({ grant_type: 'fb_exchange_token', client_id: id, client_secret: secret, fb_exchange_token: s.access_token })}`), 'Facebook did not give us lasting access.');
    const p = need(await call(`${FB()}/me/accounts?${new URLSearchParams({ fields: 'id,name,access_token,picture{url}', limit: '100', access_token: l.access_token })}`), 'Facebook did not share your Pages.');
    if (!p.data?.length) throw new PostError('That Facebook login has no Pages. Reels can only be posted to a Page.', 'permanent');
    return p.data.map((x: any) => ({ external_id: x.id, name: x.name, avatar: x.picture?.data?.url, access: x.access_token }));
  }
  if (n === 'youtube') {
    const t = need(await call(`${GO()}/token`, form({ client_id: id, client_secret: secret, grant_type: 'authorization_code', redirect_uri, code, code_verifier: verifier })), 'Google did not accept the sign-in.');
    const c = need(await call(`${YT()}/youtube/v3/channels?part=snippet&mine=true`, { headers: { Authorization: `Bearer ${t.access_token}` } }), 'YouTube did not share the channel.');
    if (!c.items?.length) throw new PostError('That Google account has no YouTube channel yet.', 'permanent');
    return c.items.map((x: any) => ({ external_id: x.id, name: x.snippet.title, avatar: x.snippet.thumbnails?.default?.url, access: t.access_token, refresh: t.refresh_token, expires_at: inSecs(t.expires_in) }));
  }
  const t = need(await call(`${TT()}/v2/oauth/token/`, form({ client_key: id, client_secret: secret, grant_type: 'authorization_code', redirect_uri, code, code_verifier: verifier })), 'TikTok did not accept the sign-in.');
  const u = need(await call(`${TT()}/v2/user/info/?fields=open_id,display_name,avatar_url`, { headers: { Authorization: `Bearer ${t.access_token}` } }), 'TikTok did not share the account name.');
  return [{ external_id: t.open_id, name: u.data?.user?.display_name ?? 'TikTok', avatar: u.data?.user?.avatar_url, access: t.access_token, refresh: t.refresh_token, expires_at: inSecs(t.expires_in) }];
}
/** Stores the accounts, up to the plan's limit. Reconnecting one you already have never counts twice. */
export async function saveAccounts(uid: string, n: Network, found: Found[]) {
  const db = requireAdmin(), limit = PLANS[await planOf(uid)].accounts;
  const have = ok(await db.from('social_accounts').select('id,network,external_id').eq('user_id', uid)) as { network: string; external_id: string }[];
  let room = limit - have.length, saved = 0;
  for (const f of found) {
    if (!have.some((h) => h.network === n && h.external_id === f.external_id) && room-- <= 0) continue;
    const a = ok(await db.from('social_accounts').upsert({ user_id: uid, network: n, external_id: f.external_id, name: f.name, avatar: f.avatar ?? null, status: 'ok' }, { onConflict: 'user_id,network,external_id' }).select('id').single()) as { id: string };
    ok(await db.from('social_tokens').upsert({ account_id: a.id, access_enc: seal(f.access), refresh_enc: f.refresh ? seal(f.refresh) : null, expires_at: f.expires_at ?? null }));
    saved++;
  }
  return { saved, skipped: found.length - saved };
}

/** A token that works now, refreshed when it is close to running out. */
export async function freshToken(db: SupabaseClient, account: { id: string; network: Network }): Promise<string> {
  const t = ok(await db.from('social_tokens').select('*').eq('account_id', account.id).maybeSingle()) as { access_enc: string; refresh_enc: string | null; expires_at: string | null } | null;
  if (!t) throw new PostError('Connect this account again.', 'reconnect');
  const left = t.expires_at ? +new Date(t.expires_at) - Date.now() : Infinity, access = open(t.access_enc), n = account.network;
  if (left > (n === 'instagram' ? 10 * 864e5 : 5 * 6e4)) return access;
  let r: { ok: boolean; status: number; json: any };
  if (n === 'instagram') r = await call(`${IG()}/refresh_access_token?${new URLSearchParams({ grant_type: 'ig_refresh_token', access_token: access })}`);
  else if (t.refresh_enc && n === 'youtube') r = await call(`${GO()}/token`, form({ client_id: NETWORKS.youtube.id!, client_secret: NETWORKS.youtube.secret!, grant_type: 'refresh_token', refresh_token: open(t.refresh_enc) }));
  else if (t.refresh_enc && n === 'tiktok') r = await call(`${TT()}/v2/oauth/token/`, form({ client_key: NETWORKS.tiktok.id!, client_secret: NETWORKS.tiktok.secret!, grant_type: 'refresh_token', refresh_token: open(t.refresh_enc) }));
  else throw new PostError('Connect this account again.', 'reconnect');
  if (!r.ok || !r.json.access_token) {
    if (n === 'instagram' && left > 0) return access; // still valid; try the refresh next time
    if (r.status >= 500) throw new PostError(`${NETWORKS[n].name} is not answering.`);
    throw new PostError(`${NETWORKS[n].name} needs you to connect again.`, 'reconnect');
  }
  ok(await db.from('social_tokens').update({ access_enc: seal(r.json.access_token), ...(r.json.refresh_token ? { refresh_enc: seal(r.json.refresh_token) } : {}), expires_at: inSecs(r.json.expires_in) }).eq('account_id', account.id));
  return r.json.access_token;
}

// ---------------------------------------------------------------- publishing
export type Post = { id: string; user_id: string; account_id: string | null; network: Network; export_path: string; title: string; caption: string; attempts: number; state: Record<string, any>; options: Record<string, any> };
type Env = { db: SupabaseClient; post: Post; token: string; to: string; fileUrl: string; until: number; save(s: Record<string, unknown>): Promise<void> };
type Result = { url: string | null } | 'later';
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const pause = async (x: Env) => { const gap = Number(e.PUBLISH_POLL_MS) || 4000; if (Date.now() + gap > x.until) return false; await sleep(gap); return true; };
const bearer = (t: string) => ({ Authorization: `Bearer ${t}` });
/** Turns a network's answer into our three kinds of failure. The network's own words are kept short. */
function check(r: { ok: boolean; status: number; json: any }, who: string) {
  const er = r.json?.error, bad = !r.ok || (er && er.code !== 'ok');
  if (!bad) return r.json;
  const text = String(er?.error_user_msg ?? er?.message ?? er ?? '').replace(/https?:\S+|[A-Za-z0-9_-]{40,}/g, '').slice(0, 160);
  if (r.status === 401 || er?.code === 190 || /access_token_invalid|scope_not_authorized|invalid_grant/.test(String(er?.code))) throw new PostError(`${who} needs you to connect again.`, 'reconnect');
  throw new PostError(`${who} said: ${text || `error ${r.status}`}`, r.status === 429 || r.status >= 500 || er?.is_transient ? 'retry' : 'permanent');
}

async function toInstagram(x: Env): Promise<Result> {
  const base = `${IG()}/${VER()}`, post = (path: string, o: Record<string, string>) => call(`${base}${path}`, { ...form(o), headers: { 'Content-Type': 'application/x-www-form-urlencoded', ...bearer(x.token) } });
  const get = (path: string) => call(`${base}${path}`, { headers: bearer(x.token) });
  if (!x.post.state.container) {
    const c = check(await post(`/${x.to}/media`, { media_type: 'REELS', video_url: x.fileUrl, caption: x.post.caption.slice(0, 2200), share_to_feed: 'true' }), 'Instagram');
    await x.save({ container: c.id });
  }
  for (;;) {
    const s = check(await get(`/${x.post.state.container}?fields=status_code,status`), 'Instagram').status_code;
    if (s === 'PUBLISHED') return { url: x.post.state.url ?? null }; // an earlier run got this far
    if (s === 'FINISHED') break;
    if (s === 'ERROR' || s === 'EXPIRED') { await x.save({ container: null }); throw new PostError('Instagram could not process this video.'); }
    if (!(await pause(x))) return 'later';
  }
  const p = check(await post(`/${x.to}/media_publish`, { creation_id: x.post.state.container }), 'Instagram');
  await x.save({ media: p.id });
  const link = await get(`/${p.id}?fields=permalink`).catch(() => null);
  return { url: link?.json.permalink ?? null };
}
async function toFacebook(x: Env): Promise<Result> {
  const reels = (o: Record<string, string>) => call(`${FB()}/${x.to}/video_reels`, { ...form({ ...o, access_token: x.token }) });
  if (!x.post.state.video) {
    const s = check(await reels({ upload_phase: 'start' }), 'Facebook');
    await x.save({ video: s.video_id, upload: s.upload_url });
  }
  const status = async () => check(await call(`${FB()}/${x.post.state.video}?${new URLSearchParams({ fields: 'status,permalink_url', access_token: x.token })}`), 'Facebook');
  if (!x.post.state.sent) {
    const target = e.FACEBOOK_BASE_URL ? `${e.FACEBOOK_BASE_URL}/rupload/${x.post.state.video}` : x.post.state.upload;
    if (!/^https?:\/\/([a-z0-9-]+\.)*(facebook\.com|localhost|127\.0\.0\.1)(:\d+)?\//.test(String(target))) throw new PostError('Facebook gave an unexpected upload address.');
    check(await call(target, { method: 'POST', headers: { Authorization: `OAuth ${x.token}`, file_url: x.fileUrl } }), 'Facebook');
    await x.save({ sent: true });
  }
  if (!x.post.state.finished) {
    const s = await status(); // an earlier run may have finished without hearing back
    if (s.status?.publishing_phase?.status !== 'complete' && s.status?.publishing_phase?.status !== 'in_progress')
      check(await reels({ upload_phase: 'finish', video_id: x.post.state.video, video_state: 'PUBLISHED', description: x.post.caption, title: x.post.title }), 'Facebook');
    await x.save({ finished: true });
  }
  for (;;) {
    const s = await status(), st = s.status ?? {};
    if (st.publishing_phase?.status === 'complete' || st.video_status === 'ready') return { url: s.permalink_url ? new URL(s.permalink_url, 'https://www.facebook.com').href : `https://www.facebook.com/reel/${x.post.state.video}` };
    if (st.video_status === 'error' || st.processing_phase?.status === 'error') { await x.save({ video: null, upload: null, sent: null, finished: null }); throw new PostError('Facebook could not process this video.'); }
    if (!(await pause(x))) return 'later';
  }
}
async function fileSize(url: string) {
  const r = await fetch(url, { headers: { Range: 'bytes=0-0' }, cache: 'no-store', signal: AbortSignal.timeout(20_000) });
  await r.arrayBuffer().catch(() => {});
  const n = Number(r.headers.get('content-range')?.split('/')[1] ?? r.headers.get('content-length'));
  if (!r.ok || !n) throw new PostError('The finished video is missing. Download it again from the editor, then reschedule.', 'permanent');
  return n;
}
const part = async (url: string, a: number, b: number) => {
  const r = await fetch(url, { headers: { Range: `bytes=${a}-${b}` }, cache: 'no-store', signal: AbortSignal.timeout(60_000) });
  if (!r.ok) throw new PostError('We could not read the finished video.');
  const buf = new Uint8Array(await r.arrayBuffer());
  return r.status === 206 ? buf : buf.subarray(a, b + 1);
};
async function toYoutube(x: Env): Promise<Result> {
  const size = await fileSize(x.fileUrl), STEP = 8 * 1024 * 1024; // multiple of 256 KB
  let at = 0;
  if (!x.post.state.session) {
    const r = await fetch(`${YT()}/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status`, { method: 'POST', signal: AbortSignal.timeout(25_000),
      headers: { ...bearer(x.token), 'Content-Type': 'application/json', 'X-Upload-Content-Length': String(size), 'X-Upload-Content-Type': 'video/mp4' },
      body: JSON.stringify({ snippet: { title: (x.post.title || x.post.caption || 'New video').replace(/[<>]/g, '').slice(0, 100), description: x.post.caption.replace(/[<>]/g, ''), categoryId: '22' }, status: { privacyStatus: x.post.options.privacy ?? 'public', selfDeclaredMadeForKids: false } }) });
    if (!r.ok) check({ ok: false, status: r.status, json: await r.json().catch(() => ({})) }, 'YouTube');
    const session = r.headers.get('location');
    if (!session) throw new PostError('YouTube did not open an upload.');
    await x.save({ session });
  } else {
    const r = await fetch(x.post.state.session, { method: 'PUT', headers: { 'Content-Range': `bytes */${size}` }, redirect: 'manual', signal: AbortSignal.timeout(25_000) });
    if (r.ok) return { url: `https://youtu.be/${(await r.json()).id}` };
    if (r.status !== 308) { await x.save({ session: null }); throw new PostError('The YouTube upload expired.'); }
    at = r.headers.get('range') ? Number(r.headers.get('range')!.split('-')[1]) + 1 : 0;
  }
  while (at < size) {
    if (Date.now() > x.until) return 'later';
    const end = Math.min(at + STEP, size) - 1, data = await part(x.fileUrl, at, end);
    const r = await fetch(x.post.state.session, { method: 'PUT', body: data, redirect: 'manual', signal: AbortSignal.timeout(120_000), headers: { 'Content-Range': `bytes ${at}-${end}/${size}`, 'Content-Type': 'video/mp4' } });
    if (r.ok) return { url: `https://youtu.be/${(await r.json()).id}` };
    if (r.status !== 308) { if (r.status < 500) await x.save({ session: null }); check({ ok: false, status: r.status, json: await r.json().catch(() => ({})) }, 'YouTube'); }
    at = r.headers.get('range') ? Number(r.headers.get('range')!.split('-')[1]) + 1 : end + 1;
  }
  throw new PostError('YouTube did not confirm the upload.');
}
export async function tiktokInfo(token: string) {
  const d = check(await call(`${TT()}/v2/post/publish/creator_info/query/`, { method: 'POST', headers: { ...bearer(token), 'Content-Type': 'application/json; charset=UTF-8' }, body: '{}' }), 'TikTok').data ?? {};
  // Until TikTok has reviewed the app, it only lets us post privately.
  const all = (d.privacy_level_options ?? []) as string[], privacy = e.TIKTOK_AUDITED === '1' ? all : all.filter((p) => p === 'SELF_ONLY');
  return { name: d.creator_nickname as string, avatar: d.creator_avatar_url as string, privacy, audited: e.TIKTOK_AUDITED === '1', comment_off: !!d.comment_disabled, duet_off: !!d.duet_disabled, stitch_off: !!d.stitch_disabled, max_seconds: Number(d.max_video_post_duration_sec) || 0 };
}
/** TikTok: chunks of 5 to 64 MB, the last one may be larger; a small file is a single chunk. */
export const tiktokChunks = (size: number) => { const chunk = size < 20_000_000 ? size : 10_000_000; return { chunk, count: Math.max(1, Math.floor(size / chunk)) }; };
async function toTiktok(x: Env): Promise<Result> {
  const json = { ...bearer(x.token), 'Content-Type': 'application/json; charset=UTF-8' };
  if (x.post.state.publish && !x.post.state.sent) await x.save({ publish: null }); // upload addresses last an hour and parts can't be resumed safely
  if (!x.post.state.publish) {
    const info = await tiktokInfo(x.token), size = await fileSize(x.fileUrl), { chunk, count } = tiktokChunks(size), o = x.post.options;
    if (!info.privacy.length) throw new PostError('TikTok allows no audience for this account. Make the account private in TikTok, then try again.', 'permanent');
    const level = info.privacy.includes(o.privacy) ? o.privacy : 'SELF_ONLY';
    if (!info.privacy.includes(level)) throw new PostError('Choose who can see this video on TikTok.', 'permanent');
    const r = check(await call(`${TT()}/v2/post/publish/video/init/`, { method: 'POST', headers: json, body: JSON.stringify({
      post_info: { title: x.post.caption.slice(0, 2200), privacy_level: level, disable_comment: info.comment_off || !o.comment, disable_duet: info.duet_off || !o.duet, disable_stitch: info.stitch_off || !o.stitch },
      source_info: { source: 'FILE_UPLOAD', video_size: size, chunk_size: chunk, total_chunk_count: count } }) }), 'TikTok').data;
    await x.save({ publish: r.publish_id });
    for (let i = 0; i < count; i++) {
      const a = i * chunk, b = i === count - 1 ? size - 1 : a + chunk - 1, data = await part(x.fileUrl, a, b);
      const up = await fetch(r.upload_url, { method: 'PUT', body: data, signal: AbortSignal.timeout(120_000), headers: { 'Content-Type': 'video/mp4', 'Content-Range': `bytes ${a}-${b}/${size}` } });
      if (!up.ok) throw new PostError('TikTok stopped the upload.');
    }
    await x.save({ sent: true });
  }
  for (;;) {
    const s = check(await call(`${TT()}/v2/post/publish/status/fetch/`, { method: 'POST', headers: json, body: JSON.stringify({ publish_id: x.post.state.publish }) }), 'TikTok').data ?? {};
    if (s.status === 'PUBLISH_COMPLETE') return { url: null };
    if (s.status === 'FAILED') { await x.save({ publish: null, sent: null }); throw new PostError(`TikTok refused the video (${String(s.fail_reason ?? 'no reason given').slice(0, 60)}).`, /spam|privacy|duration|format|picture_size|frame_rate/.test(String(s.fail_reason)) ? 'permanent' : 'retry'); }
    if (!(await pause(x))) return 'later';
  }
}
const SEND: Record<Network, (x: Env) => Promise<Result>> = { instagram: toInstagram, facebook: toFacebook, youtube: toYoutube, tiktok: toTiktok };

/** Runs one claimed post as far as the time allows. Progress is saved, so the next run carries on. */
export async function publish(db: SupabaseClient, post: Post, until: number) {
  const set = async (v: Record<string, unknown>) => { ok(await db.from('posts').update(v).eq('id', post.id).eq('status', 'publishing')); };
  try {
    if (!PLANS[await planOf(post.user_id)].accounts) throw new PostError('Your plan has ended, so this was not posted. Renew it and reschedule.', 'permanent');
    const acc = post.account_id ? (ok(await db.from('social_accounts').select('id,network,external_id').eq('id', post.account_id).eq('user_id', post.user_id).maybeSingle()) as { id: string; network: Network; external_id: string } | null) : null;
    if (!acc) throw new PostError('This account is no longer connected.', 'permanent');
    const signed = await db.storage.from('exports').createSignedUrl(post.export_path, 6 * 3600);
    if (signed.error || !signed.data) throw new PostError('The finished video is missing. Download it again from the editor, then reschedule.', 'permanent');
    const r = await SEND[acc.network]({ db, post, token: await freshToken(db, acc), to: acc.external_id, fileUrl: signed.data.signedUrl, until,
      save: async (s) => { Object.assign(post.state, s); await set({ state: post.state }); } });
    if (r === 'later') {
      const waits = Number(post.state.waits ?? 0) + 1;
      if (waits > 60) throw new PostError('The network was still processing this video after an hour.', 'permanent');
      await set({ status: 'scheduled', claimed_at: null, next_try: new Date(Date.now() + 45_000).toISOString(), state: { ...post.state, waits } });
      return 'later';
    }
    await set({ status: 'posted', url: r.url, error: null, claimed_at: null });
    return 'posted';
  } catch (err) {
    const p = err instanceof PostError ? err : new PostError('We could not reach the network.'), attempts = post.attempts + 1;
    if (!(err instanceof PostError)) console.error('[suku] publish', err instanceof Error ? `${err.name}: ${err.message}`.slice(0, 160) : '');
    if (p.kind === 'reconnect' && post.account_id) await db.from('social_accounts').update({ status: 'reconnect' }).eq('id', post.account_id);
    const again = p.kind === 'retry' && attempts < 3;
    await set({ status: again ? 'scheduled' : 'failed', attempts, error: p.message, claimed_at: null, next_try: new Date(Date.now() + 60_000 * 4 ** (attempts - 1) * 2).toISOString() });
    return again ? 'retry' : 'failed';
  }
}
