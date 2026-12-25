import { NextResponse } from 'next/server';
import { cronAllowed } from '@/server/crypto';
import { adminReady } from '@/server/env';
import { ok, requireAdmin } from '@/server/http';
import { publish, type Post } from '@/server/social';
export const runtime = 'nodejs';
export const maxDuration = 300;

/** Called every minute. Works for up to about 50 seconds; anything unfinished carries on next time. */
export async function POST(req: Request) {
  if (!cronAllowed(req)) return NextResponse.json({ error: 'Not allowed', code: 'sign_in' }, { status: 401 });
  if (!adminReady()) return NextResponse.json({ error: 'Not set up', code: 'not_configured' }, { status: 503 });
  try {
    const db = requireAdmin(), until = Date.now() + 50_000;
    const posts = ok(await db.rpc('claim_posts', { n: 5 })) as Post[];
    const results = await Promise.all(posts.map(async (p) => ({ id: p.id, result: await publish(db, p, until).catch(() => 'error') })));
    return NextResponse.json({ claimed: posts.length, results });
  } catch (e) { console.error('[suku] cron publish', e instanceof Error ? e.message.slice(0, 200) : ''); return NextResponse.json({ error: 'Failed', code: 'failed' }, { status: 500 }); }
}
