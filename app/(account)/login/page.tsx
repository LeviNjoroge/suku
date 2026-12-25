import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { accountsReady } from '@/server/env';
import { caller, safeNext } from '@/server/http';
import { Logo } from '@/ui/Logo';
import { NotSetUp } from '../NotSetUp';
import { LoginForm } from './LoginForm';
export const metadata: Metadata = { title: 'Sign in' };
export const dynamic = 'force-dynamic';

export default async function Login({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  if (!accountsReady()) return <NotSetUp />;
  const q = await searchParams, next = safeNext(typeof q.next === 'string' ? q.next : null);
  if (await caller().catch(() => null)) redirect(next);
  return (
    <main className="acc-login">
      <section>
        <Link href="/" className="logo" aria-label="Suku home"><Logo /></Link>
        <div className="in">
          <h1>Sign in to Suku</h1>
          {q.error ? <p className="acc-note bad" role="alert" style={{ margin: 0 }}>That link has expired or was already used. Send yourself a new one.</p> : null}
          <LoginForm next={next} google={process.env.NEXT_PUBLIC_GOOGLE_SIGNIN === '1'} />
          <p className="acc-dim">Just looking? <Link href="/try">Try the editor without an account</Link>.</p>
        </div>
      </section>
      <aside aria-hidden="true"><video src="/media/loop-a.mp4" autoPlay muted loop playsInline /></aside>
    </main>
  );
}
