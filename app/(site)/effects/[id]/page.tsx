import Link from 'next/link';
import { notFound } from 'next/navigation';
import { CAPTIONS } from '@/engine/captions';
import { EFFECTS, type ParamDef } from '@/engine/effects';
import { LazyFx } from '@/site/Catalog';
import { Closing } from '@/site/parts';
import { meta } from '@/site/seo';
import { BigFx } from '@/site/BigFx';

type P = { params: Promise<{ id: string }> };
export const dynamicParams = false;
export const generateStaticParams = () => [...new Set([...EFFECTS, ...CAPTIONS].map((x) => x.id))].map((id) => ({ id }));

function find(id: string) {
  const e = EFFECTS.find((x) => x.id === id);
  if (e) return { kind: 'effect' as const, id, name: e.name, what: e.blurb, say: e.say, free: !!e.free, moment: e.moment, dur: e.dur, layer: e.layer, mask: !!e.needsMask, params: e.params, more: EFFECTS.filter((x) => x.moment === e.moment && x.id !== id).concat(EFFECTS.filter((x) => x.moment !== e.moment && x.layer === e.layer)).slice(0, 4).map((x) => ({ id: x.id, name: x.name })) };
  const c = CAPTIONS.find((x) => x.id === id); if (!c) return null;
  const i = CAPTIONS.indexOf(c);
  return { kind: 'caption' as const, id, name: c.name, what: c.note, say: `Use the ${c.name} captions`, free: !!c.free, moment: '', dur: 0, layer: '', mask: false,
    params: [
      { key: 'size', label: 'Size', type: 'number', default: 1 }, { key: 'y', label: 'Height on screen', type: 'number', default: 0.74 }, { key: 'perLine', label: 'Words per line', type: 'number', default: 3 },
      { key: 'color', label: 'Text colour', type: 'color', default: '#FFFFFF' }, { key: 'accent', label: 'Key colour', type: 'color', default: '#FFB000' },
    ] as ParamDef[],
    more: [1, 2, 3, 4].map((n) => CAPTIONS[(i + n) % CAPTIONS.length]).map((x) => ({ id: x.id, name: x.name })) };
}
const LAYER: Record<string, string> = {
  behind: 'It sits between you and the wall, so your face stays clear.', over: 'It sits in front of the picture, so check that it does not cover your mouth.',
  full: 'It takes the whole screen for a moment. Use it once or twice in a video, not on every line.', camera: 'It moves the picture and adds nothing on top, so it is safe to use alongside captions.',
};
function shown(p: ParamDef) {
  if (p.type === 'color' && !p.default) return 'Your brand colour';
  if (p.type === 'color') return <span className="s-sw"><i style={{ background: String(p.default) }} />{String(p.default)}</span>;
  if (p.type === 'select') return (p.options ?? []).join(', ');
  if (p.type === 'source') return 'A picture or clip you add';
  if (p.type === 'lines') return String(p.default).split('|').join(', ');
  if (p.type === 'number' && p.min != null && p.max != null) return `${p.min} to ${p.max}, starts at ${p.default}`;
  return String(p.default) || 'Your words';
}
export async function generateMetadata({ params }: P) {
  const d = find((await params).id); if (!d) return {};
  return meta(`${d.name} ${d.kind === 'effect' ? 'effect' : 'captions'}`, `${d.what} See it on sample footage and copy the sentence that asks for it.`, `/effects/${d.id}`);
}
export default async function Detail({ params }: P) {
  const d = find((await params).id); if (!d) notFound();
  const tryIt = `/try?sample=1&fx=${d.id}`;
  return (
    <>
      <section className="s-page"><div className="s-wrap s-detail">
        <div className="s-detail-fx"><BigFx kind={d.kind} id={d.id} /></div>
        <div className="s-detail-copy">
          <Link className="s-back" href="/effects">All effects and captions</Link>
          <h1>{d.name}</h1>
          <p className="s-lead">{d.what}</p>
          <div className="s-say"><h2>Say this to get it</h2><p>{d.say}</p></div>
          <Link className="btn" href={tryIt}>Try it on the sample</Link>
          <h2>When to use it</h2>
          {d.kind === 'effect' ? <p>Suku files this under <strong>{d.moment}</strong>. {LAYER[d.layer]} It runs for {d.dur} seconds unless you change it.{d.mask ? ' It needs a clear outline of you, so film against a plain background.' : ''}</p>
            : <p>Captions run for the whole video, so pick the style that suits your voice and leave it alone. Watch one full line on your phone before you decide.</p>}
          <h2>What you can change</h2>
          {d.params.length ? <dl className="s-params">{d.params.map((p) => <div key={p.key}><dt>{p.label.replace(/ \(.*\)$/, "")}</dt><dd>{shown(p)}</dd></div>)}</dl> : <p>Only where it starts and how long it lasts.</p>}
          <p className="s-fine">{d.free ? 'Included in the Free plan.' : 'Included in the Creator and Studio plans.'}</p>
        </div>
      </div></section>
      <section className="s-sec s-paper"><div className="s-wrap"><h2>{d.kind === 'effect' ? 'Close to this one' : 'Other caption styles'}</h2><ul className="s-grid s-near">{d.more.map((m) => <li key={m.id}><Link href={`/effects/${m.id}`}><LazyFx kind={d.kind} id={m.id} /><span className="s-card-t"><b>{m.name}</b></span></Link></li>)}</ul></div></section>
      <Closing />
    </>
  );
}
