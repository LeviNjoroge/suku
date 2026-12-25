import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { accountsReady } from '@/server/env';
import { requireCaller, caller } from '@/server/http';
import { Logo } from '@/ui/Logo';
import { NotSetUp } from '../../NotSetUp';
export const metadata: Metadata = { title: 'Connect an app' };
export const dynamic = 'force-dynamic';

async function decide(form: FormData) {
  'use server';
  const me = await requireCaller(), id = String(form.get('id') ?? ''), yes = form.get('choice') === 'allow';
  const r = yes ? await me.db.auth.oauth.approveAuthorization(id, { skipBrowserRedirect: true }) : await me.db.auth.oauth.denyAuthorization(id, { skipBrowserRedirect: true });
  redirect(r.data?.redirect_url ?? `/oauth/consent?authorization_id=${encodeURIComponent(id)}&failed=1`);
}
export default async function Consent({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  if (!accountsReady()) return <NotSetUp />;
  const q = await searchParams, id = q.authorization_id ?? '', me = await caller();
  if (!me) redirect(`/login?next=${encodeURIComponent(`/oauth/consent?authorization_id=${encodeURIComponent(id)}`)}`);
  const { data, error } = id ? await me.db.auth.oauth.getAuthorizationDetails(id) : { data: null, error: true };
  if (data && !('authorization_id' in data)) redirect(data.redirect_url);
  return (
    <main className="acc-consent"><Link href="/" className="logo" style={{ textDecoration: 'none' }}><Logo /></Link>
      {error || !data || q.failed ? <><h1 style={{ fontSize: 28 }}>This request has expired</h1><p>Go back to the app you came from and connect again.</p></> : <>
        <h1 style={{ fontSize: 28 }}>Let {data.client.name || 'this app'} use your Suku account?</h1>
        <p>It will be able to:</p><ul><li>See your projects and their transcripts</li><li>Edit your projects</li><li>Start renders, which count as downloads</li></ul>
        <p className="acc-dim">Signed in as {me.email}. After you choose, you go to <code>{data.redirect_uri}</code>. Only allow this if you just asked for it.</p>
        <form action={decide} className="two"><input type="hidden" name="id" value={data.authorization_id} /><button className="btn" name="choice" value="allow">Allow</button><button className="btn ghost" name="choice" value="deny">Don&apos;t allow</button></form></>}
    </main>
  );
}
