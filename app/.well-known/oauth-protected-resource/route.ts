import { NextResponse } from 'next/server';
import { siteUrl } from '@/server/env';
export const dynamic = 'force-dynamic';
export async function GET() {
  const auth = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!auth) return NextResponse.json({ error: "Accounts aren't set up on this site yet.", code: 'not_configured' }, { status: 503 });
  return NextResponse.json({ resource: `${siteUrl()}/api/mcp`, authorization_servers: [`${auth.replace(/\/$/, '')}/auth/v1`], bearer_methods_supported: ['header'], resource_name: 'Suku' },
    { headers: { 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'public, max-age=300' } });
}
