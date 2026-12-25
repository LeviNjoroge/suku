import Link from 'next/link';
import { Demo } from '@/site/Demo';
import { GUIDES, words } from '@/site/guides';
import { Closing } from '@/site/parts';
import { meta } from '@/site/seo';
export const metadata = meta('Guides', 'Four practical guides to talking videos: cutting pauses, readable captions, editing by typing what you want, and filming a take that is easy to edit.', '/guides');
export default function Guides() {
  return <><section className="s-page"><div className="s-wrap"><div className="s-top"><h1>Learn the edit, whichever tool you use</h1><p>Short guides with something to try in each one.</p></div>
    <ul className="s-glist">{GUIDES.map((g) => <li key={g.slug}><Link href={`/guides/${g.slug}`}><h2>{g.title}</h2><p>{g.summary}</p><span>{Math.round(words(g) / 220)} min read</span></Link></li>)}</ul></div></section>
    <section className="s-sec s-paper"><div className="s-wrap s-split"><div><h2>How short should a pause be?</h2><p>Drag the slider and watch the sample take close up. The guide to cutting pauses explains where to stop.</p></div><Demo id="gap" /></div></section><Closing /></>;
}
