'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { supabaseBrowser } from '@/lib/supabase/client';
const LINKS = [['/app', 'Videos'], ['/app/styles', 'Styles'], ['/app/schedule', 'Schedule'], ['/app/settings', 'Settings']];
export function Nav() {
  const at = usePathname();
  return <nav className="acc-nav" aria-label="Account">{LINKS.map(([href, name]) => <Link key={href} href={href} aria-current={at === href ? 'page' : undefined}>{name}</Link>)}</nav>;
}
export function SignOut() {
  return <button className="acc-link" onClick={async () => { await supabaseBrowser()?.auth.signOut({ scope: 'local' }); location.assign('/'); }}>Sign out</button>;
}
