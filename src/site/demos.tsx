'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { drawCaptions, lines } from '../engine/captions';
import { applyOps, parseCommand } from '../engine/ops';
import { duration, clipsFromWords } from '../engine/timeline';
import { defaultStyle, type Doc } from '../engine/types';
import { DUR, cutWords, rawDoc, secs, wave } from './sample';

export function GapDemo() {
  const [gap, setGap] = useState(0.45);
  const clips = useMemo(() => clipsFromWords(rawDoc(), () => true, gap), [gap]), len = clips.reduce((n, c) => n + c.b - c.a, 0);
  let at = 0;
  return (
    <div className="s-demo">
      <div className="s-mini" role="img" aria-label={`The take closes up into ${clips.length} blocks`}>{clips.map((c) => { const x = at; at += c.b - c.a; return <span key={`${c.a.toFixed(2)}`} style={{ left: `${(x / DUR) * 100}%`, width: `calc(${((c.b - c.a) / DUR) * 100}% - 3px)` }}><svg viewBox="0 0 1000 100" preserveAspectRatio="none" aria-hidden="true"><path d={wave(c.a, c.b)} vectorEffect="non-scaling-stroke" /></svg></span>; })}</div>
      <p className="s-big" role="status"><strong>{secs(len)}</strong> left from {secs(DUR)}, in {clips.length} {clips.length === 1 ? 'block' : 'blocks'}</p>
      <label className="s-field">Cut silences longer than <output>{gap.toFixed(2)} seconds</output><input type="range" min={0.1} max={1.6} step={0.05} value={gap} onChange={(e) => setGap(+e.target.value)} /></label>
      <p className="s-fine">Only silence is cut here. The filler and the false start are left in.</p>
    </div>
  );
}

const LINES = lines(cutWords(), 3), T = 1.9;
export function SafeDemo() {
  const [y, setY] = useState(0.7), [style, setStyle] = useState('steady'), cv = useRef<HTMLCanvasElement>(null);
  const paint = useCallback(() => { const c = cv.current?.getContext('2d'); if (!c) return; c.clearRect(0, 0, 540, 960); drawCaptions(c, 540, 960, T, LINES, { ...defaultStyle().caption, y, style, size: 1.1 }); }, [y, style]);
  useEffect(() => { paint(); document.fonts?.load('800 40px "Bricolage Grotesque Variable"').then(paint, () => {}); }, [paint]);
  const say = y > 0.8 ? 'Under the description. An app would cover this line.' : y < 0.12 ? 'Under the tabs at the top of most apps.' : y < 0.56 ? 'On the face. It is readable, but it hides what people look at first.' : 'Clear of the face and of the app.';
  return (
    <div className="s-demo s-safe">
      <div className="s-phone"><video src="/media/loop-b.mp4#t=1" muted playsInline preload="metadata" aria-hidden="true" tabIndex={-1} /><span className="z top" /><span className="z right" /><span className="z bottom" /><canvas ref={cv} width={540} height={960} role="img" aria-label={`A caption line placed ${Math.round(y * 100)} percent of the way down`} /></div>
      <div><p className="s-big" role="status">{say}</p>
        <label className="s-field">Height of the caption<input type="range" min={0.06} max={0.94} step={0.01} value={y} onChange={(e) => setY(+e.target.value)} /></label>
        <div className="s-chips" role="group" aria-label="Contrast">{[['steady', 'Shadow'], ['ladder', 'Outline'], ['subtitle', 'Strip']].map(([id, n]) => <button type="button" key={id} aria-pressed={style === id} onClick={() => setStyle(id)}>{n}</button>)}</div>
        <p className="s-key"><i className="k2" />Areas an app may cover. Approximate.</p></div>
    </div>
  );
}

const TRY = ['Cut the pauses', 'Remove the fillers', 'Remove the false starts', 'Captions 3 words at a time', 'Move the captions up', 'Highlight 70'];
export function AskDemo() {
  const [doc, setDoc] = useState<Doc>(rawDoc), [log, setLog] = useState<{ q: string; a: string; len: number }[]>([]), [q, setQ] = useState('');
  const send = (s: string) => {
    if (!s.trim()) return;
    const r = parseCommand(doc, s); let a = 'This small reader does not know that one. Try a sentence from the list. In the editor, with an account, you can phrase it any way you like.', d = doc;
    if (r) { d = r.ops.length ? applyOps(doc, r.ops).doc : doc; a = r.reply; }
    setDoc(d); setLog((l) => [...l, { q: s, a, len: duration(d) }].slice(-6)); setQ('');
  };
  return (
    <div className="s-demo">
      <p className="s-big" role="status">Length now: <strong>{secs(duration(doc))}</strong></p>
      <div className="s-chips" role="group" aria-label="Sentences to try">{TRY.map((t) => <button type="button" key={t} onClick={() => send(t)}>{t}</button>)}</div>
      <form onSubmit={(e) => { e.preventDefault(); send(q); }}><label className="s-field">Or write your own<input type="text" value={q} maxLength={200} onChange={(e) => setQ(e.target.value)} /></label><button className="btn" type="submit">Send</button></form>
      {log.length > 0 && <ol className="s-log">{log.map((l, i) => <li key={i}><b>{l.q}</b><span>{l.a}</span><i>{secs(l.len)}</i></li>)}</ol>}
      {log.length > 0 && <button type="button" className="s-textlink" onClick={() => { setDoc(rawDoc()); setLog([]); }}>Start again with the raw take</button>}
    </div>
  );
}

export function SetupDemo() {
  return (
    <figure className="s-demo s-setup"><svg viewBox="0 0 760 300" role="img" aria-label="Side view of a filming setup: window light behind the phone, the phone at eye height about an arm's length away, and a metre or more between the speaker and the wall">
      <path d="M20 270H740" stroke="var(--ink)" strokeWidth="3" /><path d="M720 40V270" stroke="var(--ink)" strokeWidth="10" />
      <rect x="28" y="50" width="16" height="120" fill="var(--mango)" /><path d="M56 70L170 96M56 110H165M56 150L170 128" stroke="var(--mango)" strokeWidth="4" strokeLinecap="round" />
      <path d="M232 270V130" stroke="var(--ink)" strokeWidth="5" /><path d="M205 270L232 235L259 270" fill="none" stroke="var(--ink)" strokeWidth="5" /><rect x="224" y="78" width="15" height="58" rx="3" fill="var(--cobalt)" />
      <circle cx="440" cy="106" r="32" fill="var(--ink)" /><path d="M392 270v-68a40 40 0 0 1 40-44h18a40 40 0 0 1 40 44v68Z" fill="var(--ink)" />
      <path d="M246 104H400" stroke="var(--cobalt)" strokeWidth="2.5" strokeDasharray="7 7" /><path d="M500 236H708M500 228v16M708 228v16" stroke="var(--ink-2)" strokeWidth="2.5" />
      <g fill="var(--ink)" fontFamily="var(--body)" fontSize="17" fontWeight="600"><text x="28" y="34">Window</text><text x="188" y="62">Phone</text><text x="264" y="92">Eye height</text><text x="522" y="222">A metre or more</text></g>
    </svg></figure>
  );
}
export const DEMOS = { gap: GapDemo, safe: SafeDemo, ask: AskDemo, setup: SetupDemo };
