import type { Metadata } from 'next';
import { ok, pageCaller } from '@/server/http';
import { Styles, type Saved } from './Styles';
export const metadata: Metadata = { title: 'Styles' };
export default async function Page() {
  const me = await pageCaller('/app/styles');
  return <Styles initial={ok(await me.db.from('styles').select('id,name,style,uses,updated_at').order('updated_at', { ascending: false }).limit(200)) as Saved[]} />;
}
