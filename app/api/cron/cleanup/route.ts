import { NextResponse } from 'next/server';
import { cronAllowed } from '@/server/crypto';
import { adminReady } from '@/server/env';
import { removeFolder } from '@/server/files';
import { ok, requireAdmin } from '@/server/http';
export const runtime = 'nodejs';
export const maxDuration = 300;

/** Daily: raw footage goes 60 days after a project was last edited. The edit itself and the exports stay. */
export async function POST(req: Request) {
  if (!cronAllowed(req)) return NextResponse.json({ error: 'Not allowed', code: 'sign_in' }, { status: 401 });
  if (!adminReady()) return NextResponse.json({ error: 'Not set up', code: 'not_configured' }, { status: 503 });
  try {
    const db = requireAdmin(), old = ok(await db.rpc('stale_projects', { days: 60, n: 50 })) as { id: string; user_id: string }[], stop = Date.now() + 45_000;
    let files = 0, projects = 0;
    for (const p of old) {
      if (Date.now() > stop) break;
      files += await removeFolder(db, 'media', `${p.user_id}/${p.id}`);
      ok(await db.from('projects').update({ media_cleared_at: new Date().toISOString() }).eq('id', p.id)); projects++;
    }
    return NextResponse.json({ projects, files });
  } catch (e) { console.error('[suku] cleanup', e instanceof Error ? e.message.slice(0, 200) : ''); return NextResponse.json({ error: 'Failed', code: 'failed' }, { status: 500 }); }
}
