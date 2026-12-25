import { NextResponse } from 'next/server';
import { fail, ok, requireAdmin, requireCaller, route } from '@/server/http';
import { freshToken, PostError, tiktokInfo } from '@/server/social';
export const runtime = 'nodejs';
/** Who may see the video, as TikTok reports it for this account. TikTok requires asking each time. */
export const GET = route(async (req) => {
  const id = new URL(req.url).searchParams.get('id') ?? '', me = await requireCaller(), db = requireAdmin();
  if (!/^[0-9a-f-]{36}$/i.test(id)) fail('bad_request', 'Pick a TikTok account.');
  const acc = ok(await db.from('social_accounts').select('id').eq('id', id).eq('user_id', me.id).eq('network', 'tiktok').maybeSingle()) as { id: string } | null;
  if (!acc) return fail('bad_request', 'That TikTok account is not connected.');
  try { return NextResponse.json(await tiktokInfo(await freshToken(db, { id: acc.id, network: 'tiktok' }))); }
  catch (e) { return fail('failed', e instanceof PostError ? e.message : 'TikTok did not answer.'); }
});
