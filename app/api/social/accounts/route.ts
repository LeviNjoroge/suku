import { NextResponse } from 'next/server';
import { fail, ok, requireAdmin, requireCaller, route } from '@/server/http';
export const runtime = 'nodejs';
/** Disconnect: the tokens go with the row, and anything still waiting for it is cancelled. */
export const DELETE = route(async (req) => {
  const id = new URL(req.url).searchParams.get('id') ?? '';
  const me = await requireCaller(), db = requireAdmin();
  if (!/^[0-9a-f-]{36}$/i.test(id)) fail('bad_request', 'Pick an account to disconnect.');
  ok(await db.from('posts').update({ status: 'cancelled' }).eq('account_id', id).eq('user_id', me.id).eq('status', 'scheduled'));
  ok(await db.from('social_accounts').delete().eq('id', id).eq('user_id', me.id));
  return NextResponse.json({ ok: true });
});
