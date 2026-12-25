import type { Metadata } from 'next';
import { ok, pageCaller } from '@/server/http';
import { myState } from '@/server/usage';
import { Meters } from './Meters';
import { Projects, type Project } from './Projects';
export const metadata: Metadata = { title: 'Your videos' };
export default async function Home() {
  const me = await pageCaller('/app');
  const [list, state] = await Promise.all([me.db.from('projects').select('id,title,thumb,updated_at').order('updated_at', { ascending: false }).limit(120), myState(me.db)]);
  return <Projects initial={ok(list) as Project[]}><Meters state={state} /></Projects>;
}
