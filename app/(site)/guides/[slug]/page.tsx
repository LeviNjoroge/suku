import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Demo } from '@/site/Demo';
import { GUIDES, words } from '@/site/guides';
import { Closing, Json } from '@/site/parts';
import { SITE, meta } from '@/site/seo';
type P = { params: Promise<{ slug: string }> };
export const dynamicParams = false;
export const generateStaticParams = () => GUIDES.map((g) => ({ slug: g.slug }));
export async function generateMetadata({ params }: P) { const s = (await params).slug, g = GUIDES.find((x) => x.slug === s); return g ? meta(g.title, g.summary, `/guides/${g.slug}`) : {}; }
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
export default async function GuidePage({ params }: P) {
  const s = (await params).slug, i = GUIDES.findIndex((x) => x.slug === s); if (i < 0) notFound();
  const g = GUIDES[i], next = GUIDES[(i + 1) % GUIDES.length], heads = g.body.flatMap((b) => ('h' in b ? [b.h] : []));
  return (
    <>
      <Json data={{ '@context': 'https://schema.org', '@type': 'Article', headline: g.title, description: g.summary, url: `${SITE}/guides/${g.slug}`, publisher: { '@type': 'Organization', name: 'Suku' } }} />
      <article className="s-page"><div className="s-wrap s-article">
        <header><Link className="s-back" href="/guides">All guides</Link><h1>{g.title}</h1><p className="s-lead">{g.summary}</p><p className="s-fine">{Math.round(words(g) / 220)} min read</p></header>
        <nav className="s-toc" aria-label="In this guide"><ul>{heads.map((h) => <li key={h}><a href={`#${slug(h)}`}>{h}</a></li>)}</ul></nav>
        <div className="s-prose">{g.body.map((b, n) => 'h' in b ? <h2 key={n} id={slug(b.h)}>{b.h}</h2> : 'p' in b ? <p key={n}>{b.p}</p> : 'ul' in b ? <ul key={n}>{b.ul.map((x) => <li key={x}>{x}</li>)}</ul> : 'ol' in b ? <ol key={n}>{b.ol.map((x) => <li key={x}>{x}</li>)}</ol> : <Demo key={n} id={b.demo} />)}
          <Link className="s-next" href={`/guides/${next.slug}`}><span>Next guide</span><b>{next.title}</b></Link></div>
      </div></article>
      <Closing title="Now try it on a take." text="The sample opens with its words already timed." />
    </>
  );
}
