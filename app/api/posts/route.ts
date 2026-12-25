import { NextResponse } from 'next/server';
import { z } from 'zod';
import { PLANS } from '@/lib/plans';
import { body, fail, ok, requireAdmin, requireCaller, route } from '@/server/http';
import { myState } from '@/server/usage';
export const runtime = 'nodejs';

const When = z.iso.datetime({ offset: true });
const Input = z.object({ projectId: z.uuid().optional(), exportPath: z.string().min(3).max(400), caption: z.string().max(5000).default(''), title: z.string().max(200).default(''), at: When,
  accounts: z.array(z.uuid()).min(1, 'pick at least one account').max(12),
  options: z.record(z.uuid(), z.object({ privacy: z.string().max(40).optional(), comment: z.boolean().optional(), duet: z.boolean().optional(), stitch: z.boolean().optional() })).default({}) });
const soon = (at: string) => { const t = +new Date(at); if (t > Date.now() + 180 * 864e5) fail('bad_request', 'Pick a time within the next six months.'); if (t < Date.now() - 6e5) fail('bad_request', 'That time has already passed.'); return new Date(t).toISOString(); };

export const POST = route(async (req) => {
  const b = await body(req, Input), me = await requireCaller(), db = requireAdmin();
  const { plan } = await myState(me.db);
  if (!PLANS[plan].accounts) fail('upgrade', 'Posting to your accounts is part of the Creator and Studio plans.');
  if (!b.exportPath.startsWith(`${me.id}/`) || b.exportPath.includes('..')) fail('bad_request', 'That video is not in your folder.');
  const accounts = [...new Set(b.accounts)];
  const mine = ok(await me.db.from('social_accounts').select('id,network,status').in('id', accounts)) as { id: string; network: string; status: string }[];
  if (mine.length !== accounts.length) fail('bad_request', 'One of those accounts is not connected any more.');
  if (mine.some((a) => a.status !== 'ok')) fail('bad_request', 'One of those accounts needs to be connected again first.');
  if (b.projectId && !(ok(await me.db.from('projects').select('id').eq('id', b.projectId).maybeSingle()))) fail('bad_request', 'That project was not found.');
  const file = await me.db.storage.from('exports').createSignedUrl(b.exportPath, 60);
  if (file.error) fail('bad_request', 'The finished video was not found. Save it again, then schedule it.');
  const at = soon(b.at), { count } = await db.from('posts').select('id', { count: 'exact', head: true }).eq('user_id', me.id).eq('status', 'scheduled');
  if ((count ?? 0) + mine.length > 300) fail('bad_request', 'You have 300 posts waiting. Cancel some first.');
  const rows = ok(await db.from('posts').insert(mine.map((a) => ({ user_id: me.id, project_id: b.projectId ?? null, account_id: a.id, network: a.network, export_path: b.exportPath, title: b.title, caption: b.caption, at, next_try: at, options: b.options[a.id] ?? {} }))).select('id')) as { id: string }[];
  return NextResponse.json({ ids: rows.map((r) => r.id) });
});
const One = z.uuid();
export const PATCH = route(async (req) => {
  const b = await body(req, z.object({ id: One, at: When })), me = await requireCaller(), at = soon(b.at);
  // Moving a failed post is how a person asks us to try it again from the start.
  const rows = ok(await requireAdmin().from('posts').update({ at, next_try: at, status: 'scheduled', attempts: 0, error: null, state: {} }).eq('id', b.id).eq('user_id', me.id).in('status', ['scheduled', 'failed']).not('account_id', 'is', null).select('id')) as unknown[];
  if (!rows.length) fail('bad_request', 'That post can no longer be moved.');
  return NextResponse.json({ ok: true });
});
export const DELETE = route(async (req) => {
  const id = One.safeParse(new URL(req.url).searchParams.get('id')), me = await requireCaller();
  if (!id.success) return fail('bad_request', 'Pick a post to cancel.');
  const rows = ok(await requireAdmin().from('posts').update({ status: 'cancelled' }).eq('id', id.data).eq('user_id', me.id).in('status', ['scheduled', 'failed']).select('id')) as unknown[];
  if (!rows.length) fail('bad_request', 'That post has already gone out or was cancelled.');
  return NextResponse.json({ ok: true });
});
