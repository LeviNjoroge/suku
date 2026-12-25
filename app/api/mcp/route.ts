import { NextResponse } from 'next/server';
import { supabaseForToken } from '@/lib/supabase/server';
import { siteUrl } from '@/server/env';
import { handleMcp } from '@/server/mcp';
export const runtime = 'nodejs';
export const maxDuration = 60;

const denied = () => NextResponse.json({ jsonrpc: '2.0', error: { code: -32001, message: 'Sign in to Suku to use this connector.' }, id: null },
  { status: 401, headers: { 'WWW-Authenticate': `Bearer resource_metadata="${siteUrl()}/.well-known/oauth-protected-resource"` } });

export async function POST(req: Request) {
  const token = /^Bearer (\S+)$/i.exec(req.headers.get('authorization') ?? '')?.[1], db = token ? supabaseForToken(token) : null;
  if (!token || !db) return denied();
  try {
    const { data, error } = await db.auth.getClaims(token);
    if (error || !data?.claims.sub || data.claims.role !== 'authenticated') return denied();
    return await handleMcp(req, { id: data.claims.sub, db });
  } catch (e) {
    console.error('[suku] mcp', e instanceof Error ? e.message.slice(0, 200) : '');
    return NextResponse.json({ jsonrpc: '2.0', error: { code: -32603, message: 'Something went wrong.' }, id: null }, { status: 500 });
  }
}
/** Stateless: there is no stream to open and no session to end. */
const no = () => new NextResponse(null, { status: 405, headers: { Allow: 'POST' } });
export { no as GET, no as DELETE };
