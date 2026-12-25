import { NextResponse } from 'next/server';
import { z } from 'zod';
import { stop, type Row } from '@/server/billing';
import { removeFolder } from '@/server/files';
import { body, fail, ok, requireAdmin, requireCaller, route } from '@/server/http';
export const runtime = 'nodejs';
export const maxDuration = 120;
/** Payments stop first. If a provider won't confirm that, nothing is deleted, so nobody is billed for an account they can't reach. */
export const POST = route(async (req) => {
  const b = await body(req, z.object({ confirm: z.string() })), me = await requireCaller(), db = requireAdmin();
  if (b.confirm.trim().toLowerCase() !== me.email.toLowerCase()) fail('bad_request', 'Type your email address exactly to confirm.');
  const rows = ok(await db.from('subscriptions').select('*').eq('user_id', me.id).eq('mode', 'subscription').in('status', ['active', 'past_due'])) as Row[];
  for (const r of rows) await stop(r, db);
  await removeFolder(db, 'media', me.id); await removeFolder(db, 'exports', me.id);
  const { error } = await db.auth.admin.deleteUser(me.id);
  if (error) fail('failed', 'Your files are gone but the account itself could not be removed. Try once more.');
  await me.db.auth.signOut({ scope: 'local' }).catch(() => {});
  return NextResponse.json({ ok: true });
});
