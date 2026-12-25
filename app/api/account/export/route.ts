import { NextResponse } from 'next/server';
import { ok, requireCaller, route } from '@/server/http';
export const runtime = 'nodejs';
export const GET = route(async () => {
  const me = await requireCaller(), all = async (t: string, cols = '*') => ok(await me.db.from(t).select(cols).limit(5000));
  const data = { exported_at: new Date().toISOString(), account: { id: me.id, email: me.email }, profile: await all('profiles'), projects: await all('projects'), styles: await all('styles'),
    plans: await all('subscriptions', 'provider,plan,mode,status,period_end,created_at'), usage: await all('usage'), connected_accounts: await all('social_accounts', 'network,name,status,created_at'),
    posts: await all('posts', 'network,title,caption,at,status,url,error,created_at'), renders: await all('render_jobs', 'project_id,status,created_at') };
  return new NextResponse(JSON.stringify(data, null, 2), { headers: { 'Content-Type': 'application/json', 'Content-Disposition': 'attachment; filename="suku-data.json"', 'Cache-Control': 'no-store' } });
});
