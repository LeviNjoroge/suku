'use client';
import { useState } from 'react';
import { supabaseBrowser } from '@/lib/supabase/client';

const human = (m: string) => /invalid login/i.test(m) ? 'That email and password do not match.' : /not confirmed/i.test(m) ? 'Open the link we emailed you first, then sign in.' : /rate|seconds/i.test(m) ? 'Too many tries. Wait a minute, then try again.' : /password/i.test(m) ? 'Use a password with at least 8 characters.' : 'We could not sign you in. Try again.';
export function LoginForm({ next, google }: { next: string; google: boolean }) {
  const [mode, setMode] = useState<'link' | 'password' | 'new'>('link');
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [sent, setSent] = useState('');
  const db = supabaseBrowser();
  const back = () => `${location.origin}/auth/callback?next=${encodeURIComponent(next)}`;
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!db) return;
    const f = new FormData(e.currentTarget), email = String(f.get('email')).trim(), password = String(f.get('password') ?? '');
    setBusy(true); setError('');
    const r = mode === 'link' ? await db.auth.signInWithOtp({ email, options: { emailRedirectTo: back() } })
      : mode === 'new' ? await db.auth.signUp({ email, password, options: { emailRedirectTo: back() } })
      : await db.auth.signInWithPassword({ email, password });
    setBusy(false);
    if (r.error) return setError(human(r.error.message));
    if (r.data.session) location.assign(next); else setSent(email);
  }
  if (sent) return (
    <div className="acc-form" role="status">
      <p>We sent a link to <strong>{sent}</strong>. Open it on this device to sign in.</p>
      <p className="acc-dim">Nothing there after a minute? Check spam, or <button className="acc-link" onClick={() => setSent('')}>use a different email</button></p>
    </div>
  );
  return (
    <>
      {google && <button className="btn ghost" onClick={() => db?.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: back() } })}>Continue with Google</button>}
      <form className="acc-form" onSubmit={submit}>
        <label className="acc-field"><span>Email</span><input className="acc-input" name="email" type="email" autoComplete="email" required /></label>
        {mode !== 'link' && <label className="acc-field"><span>Password</span><input className="acc-input" name="password" type="password" minLength={8} autoComplete={mode === 'new' ? 'new-password' : 'current-password'} required /></label>}
        {error && <p className="acc-note bad" role="alert" style={{ margin: 0 }}>{error}</p>}
        <button className="btn" disabled={busy}>{busy ? 'One moment' : mode === 'link' ? 'Email me a sign-in link' : mode === 'new' ? 'Create account' : 'Sign in'}</button>
      </form>
      <p style={{ display: 'flex', gap: 20, flexWrap: 'wrap' }}>
        {mode !== 'link' && <button className="acc-link" onClick={() => setMode('link')}>Use an email link</button>}
        {mode !== 'password' && <button className="acc-link" onClick={() => setMode('password')}>Use a password</button>}
        {mode === 'password' && <button className="acc-link" onClick={() => setMode('new')}>Create an account</button>}
      </p>
    </>
  );
}
