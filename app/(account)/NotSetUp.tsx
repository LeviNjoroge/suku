import Link from 'next/link';
import { Logo } from '@/ui/Logo';
export function NotSetUp({ what = "Accounts aren't set up on this site yet" }: { what?: string }) {
  return (
    <main className="acc-main">
      <p style={{ marginBottom: 40 }}><Link href="/" className="logo"><Logo /></Link></p>
      <div className="acc-empty"><h1 style={{ fontSize: 32 }}>{what}</h1>
        <p>The editor still works without one. Your videos stay in this browser until you download them.</p>
        <Link className="btn" href="/try">Edit a video</Link></div>
    </main>
  );
}
