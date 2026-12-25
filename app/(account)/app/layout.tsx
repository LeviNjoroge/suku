import Link from 'next/link';
import { redirect } from 'next/navigation';
import { accountsReady } from '@/server/env';
import { caller } from '@/server/http';
import { Logo } from '@/ui/Logo';
import { NotSetUp } from '../NotSetUp';
import { Nav, SignOut } from './Nav';
export const dynamic = 'force-dynamic';

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  if (!accountsReady()) return <NotSetUp />;
  if (!(await caller())) redirect('/login?next=/app');
  return (<>
    <header className="acc-top"><div><Link href="/app" className="logo" aria-label="Your videos"><Logo /></Link><Nav /><SignOut /></div></header>
    <main className="acc-main">{children}</main>
  </>);
}
