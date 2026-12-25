'use client';
import { useState } from 'react';
import { captionById } from '../engine/captions';
import { LOOKS } from '../engine/looks';
import { defaultStyle } from '../engine/types';
import { FxPreview } from '../editor/catalog-preview';

export function SavedStyle() {
  const picks = (LOOKS.length > 6 ? LOOKS.slice(3, 7) : LOOKS.slice(0, 4)), [i, setI] = useState(Math.min(1, picks.length - 1)), l = picks[i]; if (!l) return null;
  const st = { ...defaultStyle(), ...l.style, caption: { ...defaultStyle().caption, ...l.style.caption } };
  const rows: [string, React.ReactNode][] = [
    ['Captions', captionById(st.caption.style).name], ['Words per line', st.caption.perLine],
    ['Colours', <span className="s-sw" key="c">{[...new Set([st.accent, st.ink, st.caption.color])].map((c) => <i key={c} style={{ background: c }}><span className="sr">{c}</span></i>)}</span>],
    ['Pauses kept', `under ${st.gap}s`], ['Zoom', l.zoomEvery ? `every ${l.zoomEvery}s` : 'off'], ['Music', st.music === 'none' ? 'off' : st.music.replace(/[-_]/g, ' ')],
  ];
  return (
    <div className="s-saved">
      <div className="s-sheet">
        <div className="s-pick" role="group" aria-label="Pick a style">{picks.map((p, n) => <button type="button" key={p.id} aria-pressed={n === i} onClick={() => setI(n)}>{p.name}</button>)}</div>
        <dl>{rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
      </div>
      <FxPreview key={l.id} kind="look" id={l.id} className="s-fx" active />
    </div>
  );
}
