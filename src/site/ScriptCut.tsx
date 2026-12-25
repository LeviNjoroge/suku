'use client';
import { Fragment, useMemo, useState } from 'react';
import { ALL, CUT, DUR, FILLERS, RESTARTS, WORDS, cut, secs } from './sample';

const RULES = [
  { k: 'pauses', name: 'Close the pauses', note: 'Silence longer than 0.45 seconds goes. A breath stays.' },
  { k: 'fillers', name: 'Drop the filler', note: `“${WORDS.filter((w) => FILLERS.has(w.id)).map((w) => w.text).join(' ')}” is not doing any work.` },
  { k: 'restarts', name: 'Keep the last try', note: `“${WORDS.filter((w) => RESTARTS.has(w.id) && !FILLERS.has(w.id)).map((w) => w.text).join(' ')}” was started, dropped and said again.` },
].filter((r) => (r.k === 'fillers' ? FILLERS.size : r.k === 'restarts' ? RESTARTS.size : 1)) as { k: 'pauses' | 'fillers' | 'restarts'; name: string; note: string }[];
const GAPS = new Map(WORDS.map((w, i) => [w.id, w.a - (WORDS[i - 1]?.b ?? 0)]));

export function ScriptCut() {
  const [on, setOn] = useState(ALL);
  const now = useMemo(() => cut(on), [on]);
  return (
    <div className="s-script">
      <p className="s-script-text">
        {WORDS.map((w) => { const g = GAPS.get(w.id)!, off = now.dropped.has(w.id); return (
          <Fragment key={w.id}>
            {g > 0.45 && <span className={on.pauses ? 's-snip is-cut' : 's-snip'} title={`${g.toFixed(1)} seconds of silence`}><span className="sr"> (pause, </span>{secs(g)}<span className="sr">) </span></span>}
            {off ? <del>{w.text}</del> : <span>{w.text}</span>}{' '}
          </Fragment>); })}
      </p>
      <div className="s-script-side">
        <p className="s-length" aria-live="polite"><span>{secs(DUR)}</span><svg width="28" height="14" viewBox="0 0 28 14" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-label="becomes" role="img"><path d="M1 7h25M20 1l6 6-6 6" /></svg><strong>{secs(now.dur)}</strong></p>
        <fieldset><legend>{RULES.length > 1 ? 'Turn a rule off and watch the length' : 'Switch it off and watch the length'}</legend>
          {RULES.map((r) => <label key={r.k} className="s-rule"><input type="checkbox" checked={on[r.k]} onChange={(e) => setOn({ ...on, [r.k]: e.target.checked })} /><span className="s-switch" aria-hidden="true" /><span><b>{r.name}</b><small>{r.note}</small></span></label>)}
        </fieldset>
        <p className="s-fine">Nothing is thrown away. Suku also drops lone fillers such as “um” and sentences you start twice; this speaker has none. In the editor, any cut can be put back.{now.dur !== CUT.dur ? '' : ` This take ends up as ${CUT.clips.length} blocks.`}</p>
      </div>
    </div>
  );
}
