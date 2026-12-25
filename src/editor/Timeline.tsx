'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Clip, Doc, Source } from '@/engine/types';
import { anchor, duration, keptWords, toTimeline } from '@/engine/timeline';
import { lines } from '@/engine/captions';
import { fxById } from '@/engine/effects';
import { SOUNDS } from '@/engine/sound';
import { Icon, clockText, useClock, useEd } from './ed';
import type { Strip } from './media';

const drag = (e: React.PointerEvent, move: (dx: number, e: PointerEvent) => void, end?: (moved: boolean, e: PointerEvent) => void) => {
  const x0 = e.clientX, id = e.pointerId; let moved = false;
  const m = (v: PointerEvent) => { if (v.pointerId !== id) return; if (Math.abs(v.clientX - x0) > 3) moved = true; if (moved) move(v.clientX - x0, v); };
  const u = (v: PointerEvent) => { if (v.pointerId !== id) return; removeEventListener('pointermove', m); removeEventListener('pointerup', u); removeEventListener('pointercancel', u); end?.(moved, v); };
  addEventListener('pointermove', m); addEventListener('pointerup', u); addEventListener('pointercancel', u);
};

function ClipArt({ clip, s, strip, w }: { clip: Clip; s?: Source; strip?: Strip; w: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current; if (!cv) return; const W = Math.min(6000, Math.max(1, Math.round(w))), H = 60; cv.width = W; cv.height = H; const c = cv.getContext('2d')!, len = clip.b - clip.a; let gone = false;
    const wave = () => { if (!s?.peaks?.length) return; const top = Math.max(0.05, ...s.peaks.filter((_, i) => i % 7 === 0)), k = s.peaks.length / s.dur; c.fillStyle = 'rgba(11,21,38,.72)'; c.fillRect(0, H - 20, W, 20); c.fillStyle = '#8fa8ff'; for (let x = 0; x < W; x += 2) { const a = Math.floor((clip.a + (x / W) * len) * k), b = Math.max(a + 1, Math.floor((clip.a + ((x + 2) / W) * len) * k)); let p = 0; for (let i = a; i < b; i++) p = Math.max(p, s.peaks[i] ?? 0); const h = Math.max(1, Math.min(1, p / top) * 17); c.fillRect(x, H - 1 - h, 1.4, h); } };
    if (strip) { const im = new Image(); im.onload = () => { if (gone) return; const tw = (strip.w / strip.h) * H; for (let x = 0; x < W; x += tw) { const t = clip.a + (Math.min(W, x + tw / 2) / W) * len, i = Math.max(0, Math.min(strip.n - 1, Math.floor((t / (strip.dur || 1)) * strip.n))); c.drawImage(im, i * strip.w, 0, strip.w, strip.h, x, 0, tw, H); } wave(); }; im.src = strip.url; } else wave();
    return () => { gone = true; };
  }, [clip.a, clip.b, s, strip, w]);
  return <canvas ref={ref} className="ed-art" aria-hidden="true" />;
}

const rows = <T extends { A: number; B: number }>(xs: T[]) => { const ends: number[] = []; return xs.map((x) => { let r = ends.findIndex((e) => e <= x.A + 0.01); if (r < 0) r = ends.length; ends[r] = x.B; return { ...x, r }; }); };

export function Timeline() {
  const ed = useEd(), { doc, sel, pick, run, set, clock, player, getDoc } = ed, D = duration(doc);
  const box = useRef<HTMLDivElement>(null), head = useRef<HTMLDivElement>(null); const [pps, setPps] = useState(0), [mark, setMark] = useState<number | null>(null), [snapX, setSnapX] = useState<number | null>(null);
  const fit = () => { const w = (box.current?.clientWidth ?? 800) - 40; return Math.max(4, Math.min(400, w / Math.max(3, D))); };
  const had = useRef(false), hand = useRef(false); useEffect(() => { if (D && !had.current) { had.current = true; setPps(innerWidth < 760 ? Math.max(28, fit()) : fit()); } if (!D) had.current = false; else if (!hand.current && innerWidth >= 760) { const t = setTimeout(() => setPps(fit()), 350); return () => clearTimeout(t); } }, [D]); // eslint-disable-line
  const z = pps || 40, W = D * z;
  useEffect(() => { const f = () => { const x = clock.T * z; if (head.current) head.current.style.transform = `translateX(${x}px)`; const b = box.current; if (b && clock.playing && (x < b.scrollLeft + 10 || x > b.scrollLeft + b.clientWidth - 80)) b.scrollLeft = x - 60; }; f(); return clock.sub(f); }, [clock, z]);
  const text = useMemo(() => (doc.style.caption.on ? lines(keptWords(doc), doc.style.caption.perLine) : []), [doc]);
  const fx = useMemo(() => rows(doc.fx.map((f) => ({ f, at: toTimeline(doc, f.src, f.t) })).filter((x) => x.at).map((x) => ({ f: x.f, A: x.at!.T, B: x.at!.T + x.f.dur })).sort((a, b) => a.A - b.A)), [doc]);
  const hits = useMemo(() => doc.sfx.map((s) => ({ s, at: toTimeline(doc, s.src, s.t) })).filter((x) => x.at), [doc]);
  const stops = (d: Doc) => { const o = [clock.T]; let s = 0; for (const c of d.clips) { o.push(s); s += c.b - c.a; } o.push(s); for (const w of keptWords(d)) o.push(w.A); return o; };
  const snap = (T: number, d: Doc, off: boolean) => { if (off) { setSnapX(null); return T; } let best = T, gap = 7 / z; for (const x of stops(d)) if (Math.abs(x - T) < gap) { gap = Math.abs(x - T); best = x; } setSnapX(best === T ? null : best); return best; };
  const at = (e: { clientX: number }) => { const r = box.current!.getBoundingClientRect(); return Math.max(0, Math.min(D, (e.clientX - r.left + box.current!.scrollLeft - 12) / z)); };
  const scrub = (e: React.PointerEvent) => { if (e.button) return; e.preventDefault(); player?.seek(at(e)); drag(e, (_, v) => player?.seek(at(v))); };
  const zoom = (n: number, keep = clock.T) => { hand.current = true; const b = box.current, x = keep * z - (b?.scrollLeft ?? 0), v = Math.max(4, Math.min(400, n)); setPps(v); requestAnimationFrame(() => { if (b) b.scrollLeft = keep * v - x; }); };
  const pinch = useRef<{ d: number; z: number } | null>(null), pts = useRef(new Map<number, number>());
  useEffect(() => { const b = box.current; if (!b) return; const f = (e: WheelEvent) => { if (e.ctrlKey || e.metaKey) { e.preventDefault(); zoom(z * Math.exp(-e.deltaY * 0.004)); } }; b.addEventListener('wheel', f, { passive: false }); return () => b.removeEventListener('wheel', f); });
  const tick = [0.5, 1, 2, 5, 10, 15, 30, 60].find((s) => s * z > 56) ?? 120; const starts: number[] = []; doc.clips.reduce((n, c) => { starts.push(n); return n + c.b - c.a; }, 0);
  const trim = (e: React.PointerEvent, c: Clip, side: 'a' | 'b') => { e.stopPropagation(); e.preventDefault(); pick({ type: 'clip', id: c.id }); const v0 = c[side]; drag(e, (dx) => { const s = doc.sources.find((x) => x.id === c.src), v = v0 + dx / z; run([{ op: 'trim_clip', id: c.id, [side]: side === 'a' ? Math.max(0, Math.min(c.b - 0.1, v)) : Math.min(s?.dur ?? v, Math.max(c.a + 0.1, v)) }], `trim-${c.id}-${side}`); }); };
  const lift = (e: React.PointerEvent, c: Clip, i: number) => {
    if (e.button) return; const touch = e.pointerType === 'touch', on = sel?.id === c.id; if (touch && !on) return; e.stopPropagation(); let to = i;
    drag(e, (_, v) => { const T = at(v); to = doc.clips.length; for (let j = 0; j < doc.clips.length; j++) if (T < starts[j] + (doc.clips[j].b - doc.clips[j].a) / 2) { to = j; break; } setMark(to >= doc.clips.length ? D : starts[to]); }, (m, v) => { setMark(null); if (!m) { pick({ type: 'clip', id: c.id }); player?.seek(at(v)); return; } const n = to > i ? to - 1 : to; if (n !== i) run([{ op: 'move_clip', id: c.id, to: n }]); });
  };
  const selClip = sel?.type === 'clip' ? doc.clips.findIndex((c) => c.id === sel.id) : -1;
  const remove = () => removeSel(ed);
  return (
    <section className="ed-time" aria-label="Timeline">
      <div className="ed-tools">
        <button className="ed-ib" onClick={() => run([{ op: 'split', at: clock.T }])} disabled={!D}><Icon n="split" /><span>Split</span></button>
        <button className="ed-ib" onClick={remove} disabled={!sel || (sel.type === 'clip' && doc.clips.length < 2)}><Icon n="trash" /><span>Delete</span></button>
        {selClip >= 0 && doc.clips.length > 1 && <><button className="ed-ib" aria-label="Move clip earlier" disabled={!selClip} onClick={() => run([{ op: 'move_clip', id: sel!.id, to: selClip - 1 }])}><Icon n="left" /></button><button className="ed-ib" aria-label="Move clip later" disabled={selClip === doc.clips.length - 1} onClick={() => run([{ op: 'move_clip', id: sel!.id, to: selClip + 1 }])}><Icon n="right" /></button></>}
        <Length D={D} n={doc.clips.length} />
        <label className="ed-zoom"><span>Zoom</span><input type="range" min={0} max={100} value={(Math.log(z / 4) / Math.log(100)) * 100} onChange={(e) => zoom(4 * Math.pow(100, Number(e.target.value) / 100))} aria-label="Timeline zoom" /></label>
        <button className="ed-ib ed-fit" onClick={() => { hand.current = false; setPps(fit()); if (box.current) box.current.scrollLeft = 0; }}><span>Fit</span></button>
      </div>
      <div className="ed-lanes" ref={box}
        onPointerDown={(e) => { if (e.pointerType === 'touch') { pts.current.set(e.pointerId, e.clientX); if (pts.current.size === 2) { const [a, b] = [...pts.current.values()]; pinch.current = { d: Math.abs(a - b) || 1, z }; } } }}
        onPointerMove={(e) => { if (pts.current.has(e.pointerId)) { pts.current.set(e.pointerId, e.clientX); if (pinch.current && pts.current.size === 2) { const [a, b] = [...pts.current.values()]; zoom((pinch.current.z * Math.abs(a - b)) / pinch.current.d); } } }}
        onPointerUp={(e) => { pts.current.delete(e.pointerId); pinch.current = null; }} onPointerCancel={(e) => { pts.current.delete(e.pointerId); pinch.current = null; }}>
        <div className="ed-inner" style={{ width: W + 24 }}>
          <div className="ed-ruler" onPointerDown={scrub}>{Array.from({ length: Math.min(900, Math.floor(D / tick) + 1) }, (_, i) => <span key={i} style={{ left: i * tick * z }}>{clockText(i * tick, tick < 1)}</span>)}</div>
          <div className="ed-lane ed-video" role="list" aria-label="Clips" onPointerDown={(e) => { if (e.target === e.currentTarget) { pick(null); scrub(e); } }}>
            {doc.clips.map((c, i) => { const w = (c.b - c.a) * z, s = doc.sources.find((x) => x.id === c.src), on = sel?.id === c.id; return (
              <div key={c.id} role="listitem" className={`ed-clip${on ? ' on' : ''}`} style={{ left: starts[i] * z, width: Math.max(3, w - 2) }}>
                <button className="ed-hit" aria-label={`Clip ${i + 1}, ${(c.b - c.a).toFixed(1)} seconds, ${s?.name ?? ''}`} aria-pressed={on} onPointerDown={(e) => lift(e, c, i)} onClick={(e) => { if (e.detail === 0 || !on) { pick({ type: 'clip', id: c.id }); } }}><ClipArt clip={c} s={s} strip={ed.strips[c.src]} w={w} /></button>
                {w > 24 && <><span className="ed-grip l" onPointerDown={(e) => trim(e, c, 'a')} /><span className="ed-grip r" onPointerDown={(e) => trim(e, c, 'b')} /></>}
              </div>); })}
            {mark !== null && <i className="ed-mark" style={{ left: mark * z }} />}
          </div>
          {text.length > 0 && <div className="ed-lane ed-text" aria-label="Captions">{text.map((l) => <button key={l.words[0].id} style={{ left: l.A * z, width: Math.max(4, (l.B - l.A) * z - 2) }} onClick={() => { player?.seek(l.A + 0.01); ed.go('script'); }} title={l.words.map((w) => w.text).join(' ')}>{l.words.map((w) => w.text).join(' ')}</button>)}</div>}
          {fx.length > 0 && <div className="ed-lane ed-fxl" aria-label="Effects" style={{ height: Math.min(4, Math.max(...fx.map((x) => x.r + 1))) * 28 }}>{fx.map(({ f, A, B, r }) => { const name = fxById(f.kind)?.name ?? f.kind, on = sel?.id === f.id; return (
            <div key={f.id} className={`ed-fx${on ? ' on' : ''}`} style={{ left: A * z, width: Math.max(16, (B - A) * z - 2), top: Math.min(3, r) * 28 }}>
              <button className="ed-hit" aria-pressed={on} aria-label={`${name} at ${clockText(A)}`} onPointerDown={(e) => { if (e.button || (e.pointerType === 'touch' && !on)) return; e.stopPropagation(); drag(e, (dx, v) => run([{ op: 'update_effect', id: f.id, at: Math.max(0, snap(A + dx / z, getDoc(), v.altKey)) }], `fx-${f.id}`), () => setSnapX(null)); }} onClick={() => { pick({ type: 'fx', id: f.id }); ed.go('effects'); if (clock.T < A || clock.T > B) player?.seek(A + Math.min(0.5, f.dur / 2)); }}>{name}</button>
              <span className="ed-grip r" onPointerDown={(e) => { e.stopPropagation(); e.preventDefault(); drag(e, (dx, v) => run([{ op: 'update_effect', id: f.id, dur: Math.max(0.2, snap(B + dx / z, getDoc(), v.altKey) - A) }], `fxd-${f.id}`), () => setSnapX(null)); }} />
            </div>); })}</div>}
          {(hits.length > 0 || doc.style.music !== 'none') && <div className={`ed-lane ed-snd${doc.style.sounds ? '' : ' off'}`} aria-label="Sounds">
            {doc.style.music !== 'none' && <button className="ed-bed" style={{ width: W }} onClick={() => ed.go('sound')}>{SOUNDS.find((s) => s.id === doc.style.music)?.name ?? 'Music'}</button>}
            {hits.map(({ s, at: h }) => <button key={s.id} className={sel?.id === s.id ? 'on' : ''} style={{ left: h!.T * z }} aria-pressed={sel?.id === s.id} title={SOUNDS.find((x) => x.id === s.sound)?.name} aria-label={`${SOUNDS.find((x) => x.id === s.sound)?.name ?? 'Sound'} at ${clockText(h!.T)}`} onClick={() => { pick({ type: 'sfx', id: s.id }); ed.go('sound', false); }} onPointerDown={(e) => { if (e.button) return; drag(e, (dx, v) => { const d = getDoc(), p = anchor(d, Math.max(0, snap(h!.T + dx / z, d, v.altKey))); set({ ...d, sfx: d.sfx.map((x) => (x.id === s.id ? { ...x, ...p } : x)) }, `sfx-${s.id}`); }, () => setSnapX(null)); }} />)}
          </div>}
          {snapX !== null && <i className="ed-snap" style={{ left: snapX * z + 12 }} />}
          <div className="ed-head" ref={head}><i onPointerDown={scrub} /></div>
        </div>
      </div>
    </section>
  );
}
const Length = ({ D, n }: { D: number; n: number }) => { const t = useClock((T) => clockText(T)); return <p className="ed-len"><b>{t}</b> / {clockText(D)}<span>{n} {n === 1 ? 'clip' : 'clips'}</span></p>; };
export function removeSel(ed: ReturnType<typeof useEd>) {
  const { sel, doc, run, pick, set } = ed; if (!sel) return;
  if (sel.type === 'fx') run([{ op: 'remove_effect', id: sel.id }]); else if (sel.type === 'sfx') run([{ op: 'remove_sound', id: sel.id }]);
  else { if (doc.clips.length < 2) return; const i = doc.clips.findIndex((c) => c.id === sel.id); if (i >= 0) set({ ...doc, clips: doc.clips.filter((_, j) => j !== i) }); }
  pick(null);
}
