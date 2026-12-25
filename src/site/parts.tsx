import Link from 'next/link';
export const Json = ({ data }: { data: object }) => <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, '\\u003c') }} />;
export const Go = ({ href, children }: { href: string; children: React.ReactNode }) => (
  <Link className="s-go" href={href}>{children}<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg></Link>
);
export const Actions = ({ sample = '/try?sample=1' }: { sample?: string }) => (
  <div className="s-actions"><Link className="btn" href="/try">Edit a video</Link><Link className="btn ghost" href={sample}>Open the sample</Link></div>
);
export const Closing = ({ title = 'Bring the take you have been putting off.', text = 'It opens in this browser. No account, no install.' }: { title?: string; text?: string }) => (
  <section className="s-close"><div className="s-wrap"><h2>{title}</h2><div><p>{text}</p><Actions /></div></div></section>
);
