'use client';
import { useState } from 'react';
import type { Style } from '@/engine/types';
import { CAPTIONS } from '@/engine/captions';
import { supabaseBrowser } from '@/lib/supabase/client';
export type Saved = { id: string; name: string; style: Partial<Style>; uses: number; updated_at: string };
const colour = (c: unknown) => (typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c) ? c : null);
export function Styles({ initial }: { initial: Saved[] }) {
  const [list, setList] = useState(initial), [error, setError] = useState('');
  const rename = async (s: Saved) => { const name = prompt('Name this style', s.name)?.trim().slice(0, 120); if (!name || name === s.name) return;
    const r = await supabaseBrowser()?.from('styles').update({ name }).eq('id', s.id); if (!r || r.error) return setError('We could not rename that style.'); setError(''); setList((l) => l.map((x) => (x.id === s.id ? { ...x, name } : x))); };
  const remove = async (s: Saved) => { if (!confirm(`Delete the style "${s.name}"? Videos that already use it keep their look.`)) return;
    const r = await supabaseBrowser()?.from('styles').delete().eq('id', s.id); if (!r || r.error) return setError('We could not delete that style.'); setError(''); setList((l) => l.filter((x) => x.id !== s.id)); };
  return (<>
    <div className="acc-head"><h1>Styles</h1></div>
    {error && <p className="acc-note bad" role="alert">{error}</p>}
    {!list.length ? <div className="acc-empty"><h2>Save a look once, use it on every video</h2><p>In the editor, set the captions, colours, music and pace the way you like, then save them as a style. It shows up here and in every new video.</p><a className="btn" href="/app">Go to your videos</a></div>
      : <ul className="acc-rows">{list.map((s) => { const cap = CAPTIONS.find((c) => c.id === s.style.caption?.style)?.name, dots = [...new Set([colour(s.style.accent), colour(s.style.caption?.color), colour(s.style.ink)].filter(Boolean))] as string[];
        return <li key={s.id}><span style={{ display: 'flex', gap: 4 }} aria-hidden="true">{dots.map((c) => <i key={c} style={{ width: 22, height: 22, borderRadius: 6, background: c, boxShadow: 'inset 0 0 0 1px rgb(11 21 38 / .15)' }} />)}</span>
          <div className="grow"><strong>{s.name}</strong><p className="acc-dim">{[cap && `${cap} captions`, s.uses ? `used ${s.uses} ${s.uses === 1 ? 'time' : 'times'}` : 'not used yet'].filter(Boolean).join(', ')}</p></div>
          <div className="acts"><button className="acc-link" onClick={() => rename(s)}>Rename</button><button className="acc-link danger" onClick={() => remove(s)}>Delete</button></div></li>; })}</ul>}
  </>);
}
