'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Logo } from '../ui/Logo';

const NAV = [['/effects', 'Effects'], ['/guides', 'Guides'], ['/free', 'Free tools'], ['/pricing', 'Pricing']] as const;

export function Header() {
  const [open, setOpen] = useState(false), path = usePathname(), btn = useRef<HTMLButtonElement>(null);
  useEffect(() => setOpen(false), [path]);
  useEffect(() => {
    if (!open) return;
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); btn.current?.focus(); } };
    addEventListener('keydown', key); return () => removeEventListener('keydown', key);
  }, [open]);
  const cur = (h: string) => (path === h || path.startsWith(`${h}/`) ? 'page' as const : undefined);
  return (
    <header className="s-head"><div className="s-wrap">
      <Link href="/" className="s-brand" aria-label="Suku home"><Logo /></Link>
      <nav className="s-nav" aria-label="Main">{NAV.map(([h, t]) => <Link key={h} href={h} aria-current={cur(h)}>{t}</Link>)}</nav>
      <Link className="s-signin" href="/login">Sign in</Link>
      <Link className="btn s-cta" href="/try">Edit a video</Link>
      <button ref={btn} type="button" className="s-burger" aria-expanded={open} aria-controls="s-menu" onClick={() => setOpen(!open)}>
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" aria-hidden="true"><path d={open ? 'M6 6l12 12M18 6L6 18' : 'M3 8h13M8 16h13'} /></svg>
        <span className="sr">{open ? 'Close menu' : 'Open menu'}</span>
      </button>
    </div>
      <nav id="s-menu" className="s-menu" aria-label="Phone menu" hidden={!open}>
        {NAV.map(([h, t]) => <Link key={h} href={h} aria-current={cur(h)} onClick={() => setOpen(false)}>{t}</Link>)}
        <Link href="/login" onClick={() => setOpen(false)}>Sign in</Link>
      </nav>
    </header>
  );
}

export function Footer() {
  return (
    <footer className="s-foot"><div className="s-wrap">
      <div className="s-foot-top"><Logo size={34} /><p>A video editor for people who talk to camera.</p></div>
      <nav aria-label="Footer">
        <div><h2>Editor</h2><Link href="/try">Edit a video</Link><Link href="/try?sample=1">Open the sample</Link><Link href="/effects">Effects</Link><Link href="/pricing">Pricing</Link></div>
        <div><h2>Learn</h2><Link href="/guides">Guides</Link><Link href="/free">Free tools</Link></div>
        <div><h2>Account</h2><Link href="/login">Sign in</Link><Link href="/app/settings">Settings</Link></div>
        <div><h2>Legal</h2><Link href="/privacy">Privacy</Link><Link href="/terms">Terms</Link></div>
      </nav>
      <p className="s-credit">Sample footage: <a href="https://commons.wikimedia.org/wiki/File:WIKITONGUES-_Sam_speaking_English.webm" rel="noopener">“Sam speaking English”</a> by Bogreudell, Wikitongues, <a href="https://creativecommons.org/licenses/by-sa/4.0/" rel="license noopener">CC BY-SA 4.0</a>. Cropped, shortened and shown with effects; our edited clips carry the same licence. The speaker does not endorse Suku.</p>
    </div></footer>
  );
}
