'use client';
import { useEffect, useRef } from 'react';
import type { Doc } from '@/engine/types';
import { emptyDoc } from '@/engine/types';
import { fxById, defaults } from '@/engine/effects';
import { applyLook, LOOKS } from '@/engine/looks';
import { renderFrame, type MediaFrames } from '@/engine/render';
import { FONT_LIST } from '@/engine/draw';

/** One footage loop shared by every card on the page. */
type Loop = { v: HTMLVideoElement; m: HTMLVideoElement; mask: HTMLCanvasElement; pic: HTMLCanvasElement; hasMask: boolean; ok: boolean };
type Card = { draw: (t: number) => void; still: boolean; done: boolean; from: number; rest: number };
const SRC = { a: '/media/loop-a', b: '/media/loop-b' };
let loops: { a: Loop; b: Loop } | null = null, timer = 0, last = 0, t0 = 0;
const live = new Set<Card>();
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const el = (src: string) => { const v = document.createElement('video'); v.muted = true; v.loop = true; v.playsInline = true; v.preload = 'auto'; v.src = src; return v; };
function make(k: 'a' | 'b'): Loop {
  const cv = (w: number, h: number) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
  const L: Loop = { v: el(`${SRC[k]}.mp4`), m: el(`${SRC[k]}-matte.mp4`), mask: cv(108, 192), pic: cv(432, 768), hasMask: false, ok: false };
  L.m.addEventListener('error', () => { L.hasMask = false; }); return L;
}
function grab(L: Loop) {
  if (L.v.readyState >= 2) { L.pic.getContext('2d')!.drawImage(L.v, 0, 0, L.pic.width, L.pic.height); L.ok = true; }
  if (L.m.readyState >= 2) {
    if (Math.abs(L.m.currentTime - L.v.currentTime) > 0.09 && !L.m.seeking) L.m.currentTime = L.v.currentTime;
    const x = L.mask.getContext('2d', { willReadFrequently: true })!; x.drawImage(L.m, 0, 0, 108, 192); const d = x.getImageData(0, 0, 108, 192);
    for (let i = 0; i < d.data.length; i += 4) { d.data[i + 3] = d.data[i]; d.data[i] = d.data[i + 1] = d.data[i + 2] = 255; } x.putImageData(d, 0, 0); L.hasMask = true;
  }
}
function tick(now: number) {
  timer = live.size ? requestAnimationFrame(tick) : 0; if (now - last < 64) return; last = now; if (!loops) return;
  const still = calm(); for (const L of [loops.a, loops.b]) { if (!still) for (const v of [L.v, L.m]) if (v.paused) v.play().catch(() => {}); grab(L); }
  if (!loops.a.ok || !loops.b.ok) return; t0 ||= now;
  for (const c of live) { if ((still || c.still) && c.done) continue; c.from ||= now; c.draw(still || c.still ? -1 : c.rest + (now - c.from) / 1000); c.done = (loops.a.hasMask && loops.b.hasMask) || now - t0 > 3000; }
  if (!live.size) stop();
}
const stop = () => { if (loops) for (const L of [loops.a, loops.b]) { L.v.pause(); L.m.pause(); } };
function join(c: Card) {
  if (!loops) { loops = { a: make('a'), b: make('b') }; void Promise.allSettled(FONT_LIST.map((f) => document.fonts.load(`700 24px "${f}"`))); }
  live.add(c); if (!timer) timer = requestAnimationFrame(tick);
  return () => { live.delete(c); c.from = 0; if (loops?.a.ok) c.draw(-1); if (!live.size) stop(); };
}
const media: MediaFrames = {
  frame: (s) => { const L = loops?.[s === 'b' ? 'b' : 'a']; return L?.ok ? { img: L.pic, w: L.pic.width, h: L.pic.height } : null; },
  mask: (s) => { const L = loops?.[s === 'b' ? 'b' : 'a']; return L?.hasMask ? L.mask : null; },
};
const SAY = 'Say one thing well and people stay'.split(' ');
/** Half the cards use each clip, so a wall of previews is not one face repeated. */
const side = (id: string) => ([...id].reduce((n, ch) => n + ch.charCodeAt(0), 0) % 2 ? 'b' : 'a');
export function previewDoc(kind: 'effect' | 'caption' | 'look', id: string): { doc: Doc; len: number; rest: number } {
  const S = side(id), other = S === 'a' ? 'b' : 'a';
  let d = emptyDoc('Preview'); const def = kind === 'effect' ? fxById(id) : undefined, len = def ? Math.min(9, def.dur + 0.9) : SAY.length * 0.42 + 0.8;
  d.sources = ['a', 'b'].map((s) => ({ id: s, name: s, kind: 'video' as const, dur: 60, w: 540, h: 960 })); d.clips = [{ id: 'c', src: S, a: 0, b: len }];
  d.words = SAY.map((text, i) => ({ id: `w${i}`, src: S, a: 0.2 + i * 0.42, b: 0.56 + i * 0.42, text, hl: i === 2 })); d.style.music = 'none';
  if (kind === 'look') { d = applyLook(d, id); const z = LOOKS.find((l) => l.id === id)?.zoomEvery; if (z && fxById('punch-in')) d.fx = [{ id: 'z', kind: 'punch-in', src: S, t: 1.4, dur: 1.2, p: defaults(fxById('punch-in')!) }]; }
  if (kind === 'caption') d.style.caption = { ...d.style.caption, style: id, y: 0.62, size: 1.2 };
  if (def) { d.style.caption.on = false; const p = defaults(def); for (const q of def.params) if (q.type === 'source') p[q.key] = other; d.fx = [{ id: 'f', kind: id, src: S, t: 0.25, dur: def.dur, p }]; }
  return { doc: d, len, rest: def ? 0.25 + def.dur * 0.55 : 1.35 };
}
export function FxPreview({ kind, id, className, active = true, large = false }: { kind: 'effect' | 'caption' | 'look'; id: string; className?: string; active?: boolean; large?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current; if (!cv) return; const { doc, len, rest } = previewDoc(kind, id), c = cv.getContext('2d')!;
    const k: Card = { still: !active, done: false, from: 0, rest, draw: (t) => { c.save(); try { renderFrame(c, cv.width, cv.height, doc, t < 0 ? rest : t % len, media); } catch { /* one bad item must not stop the page */ } c.restore(); } };
    let off: (() => void) | null = null;
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting && !off) off = join(k); else if (!e.isIntersecting && off) { off(); off = null; } }, { rootMargin: '80px' });
    io.observe(cv); return () => { io.disconnect(); off?.(); };
  }, [kind, id, active]);
  return <canvas ref={ref} width={large ? 432 : 234} height={large ? 768 : 416} className={className} style={{ width: '100%', height: 'auto', aspectRatio: '9 / 16', display: 'block', background: '#0b1526' }} aria-hidden="true" />;
}
