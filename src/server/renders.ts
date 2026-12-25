import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { PLANS } from '@/lib/plans';
import { fail, ok, requireAdmin } from './http';
import { adjust, myState, take } from './usage';
/** Queues a finished video on our side. Counts as one download. */
export async function queueRender(uid: string, db: SupabaseClient, projectId: string) {
  const { plan } = await myState(db), admin = requireAdmin();
  if (process.env.RENDER_WORKER !== '1') fail('not_configured', "Rendering on our side isn't running yet. Open the project in Suku to download it.");
  if (plan !== 'studio') fail('upgrade', 'Rendering through the connector is part of the Studio plan.');
  if (!ok(await db.from('projects').select('id').eq('id', projectId).maybeSingle())) fail('bad_request', 'That project was not found.');
  const t = await take(db, 'exports', 1);
  if (!t.allowed) fail('upgrade', `You have used all ${t.limit} downloads for this month.`);
  const r = await admin.from('render_jobs').insert({ user_id: uid, project_id: projectId, watermark: PLANS[plan].watermark }).select('id,status').single();
  if (r.error) { await adjust(uid, 'exports', -1); throw new Error(`database: ${r.error.message}`); }
  return r.data as { id: string; status: string };
}
