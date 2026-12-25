import type { EmailOtpType } from '@supabase/supabase-js';
import { NextResponse } from 'next/server';
import { supabaseServer } from '@/lib/supabase/server';
import { siteUrl } from '@/server/env';
import { safeNext } from '@/server/http';
export const runtime = 'nodejs';
const TYPES = ['email', 'signup', 'magiclink', 'recovery', 'invite', 'email_change'];

export async function GET(req: Request) {
  const u = new URL(req.url), q = u.searchParams, next = safeNext(q.get('next'));
  // Stay on the address the person is using, so the cookie and the page match (previews included).
  const host = req.headers.get('x-forwarded-host') ?? req.headers.get('host'), proto = req.headers.get('x-forwarded-proto') ?? u.protocol.replace(':', '');
  const base = host ? `${proto.split(',')[0]}://${host}` : siteUrl();
  const db = await supabaseServer(), code = q.get('code'), hash = q.get('token_hash'), type = q.get('type') ?? 'email';
  let good = false;
  if (db && code) good = !(await db.auth.exchangeCodeForSession(code)).error;
  else if (db && hash && TYPES.includes(type)) good = !(await db.auth.verifyOtp({ token_hash: hash, type: type as EmailOtpType })).error;
  return NextResponse.redirect(good ? `${base}${next}` : `${base}/login?error=link&next=${encodeURIComponent(next)}`, 303);
}
