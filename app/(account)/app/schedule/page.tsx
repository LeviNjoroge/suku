import type { Metadata } from 'next';
import { PLANS } from '@/lib/plans';
import { NETWORKS, networkReady, type Network } from '@/server/env';
import { ok, pageCaller } from '@/server/http';
import { myState } from '@/server/usage';
import { Schedule, type Account, type PostRow } from './Schedule';
export const metadata: Metadata = { title: 'Schedule' };
const NOTES: Record<string, [string, 'good' | 'bad' | '']> = {
  connected: ['Connected. You can pick this account when you schedule a video.', 'good'], connected_some: ['Connected as many as your plan allows. Studio has room for more.', ''],
  full: ['Your plan has no room for another account. Disconnect one first, or move to Studio.', 'bad'], refused: ['The network did not finish the connection. Try again, and accept every permission it asks for.', 'bad'],
  cancelled: ['Nothing was connected.', ''], try_again: ['That took too long or came from another window. Start again from here.', 'bad'], not_ready: ["That network isn't set up on this site yet.", 'bad'], upgrade: ['Connecting accounts is part of the Creator and Studio plans.', ''],
};
export default async function Page({ searchParams }: { searchParams: Promise<{ note?: string }> }) {
  const me = await pageCaller('/app/schedule'), note = NOTES[(await searchParams).note ?? ''];
  const from = new Date(Date.now() - 60 * 864e5).toISOString();
  const [posts, accounts, state] = await Promise.all([
    me.db.from('posts').select('id,network,account_id,title,caption,at,status,error,url').neq('status', 'cancelled').gte('at', from).order('at').limit(1000),
    me.db.from('social_accounts').select('id,network,name,status').order('created_at'), myState(me.db)]);
  return (<>
    <div className="acc-head"><h1>Schedule</h1></div>
    {note && <p className={`acc-note ${note[1]}`} role="status">{note[0]}</p>}
    <Schedule posts={ok(posts) as PostRow[]} accounts={ok(accounts) as Account[]} max={PLANS[state.plan].accounts}
      networks={(Object.keys(NETWORKS) as Network[]).map((id) => ({ id, name: NETWORKS[id].name, ready: networkReady(id) }))} />
  </>);
}
