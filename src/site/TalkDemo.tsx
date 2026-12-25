'use client';
import { useState } from 'react';
import Link from 'next/link';
import { EFFECTS, MOMENTS } from '../engine/effects';
import { FxPreview } from '../editor/catalog-preview';

const PICKS = MOMENTS.map((m) => EFFECTS.find((e) => e.moment === m)!).filter(Boolean).slice(0, 5);
export function TalkDemo() {
  const [i, setI] = useState(0), d = PICKS[i]; if (!d) return null;
  return (
    <div className="s-talk">
      <div className="s-asks" role="group" aria-label="Example instructions">
        {PICKS.map((p, n) => <button key={p.id} type="button" aria-pressed={n === i} onClick={() => setI(n)}>{p.say}</button>)}
      </div>
      <div className="s-answer">
        <FxPreview key={d.id} kind="effect" id={d.id} className="s-fx" active />
        <div aria-live="polite"><h3>{d.name}</h3><p>{d.blurb}</p><Link href={`/try?sample=1&fx=${d.id}`} className="s-textlink">Try it on the sample</Link></div>
      </div>
    </div>
  );
}
