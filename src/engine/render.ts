import type { Ctx } from './draw';
import type { Doc, Fx } from './types';
import type { FxDef, FxEnv, Head } from './effects';
import type { Line } from './captions';
import { F, clamp, font, inOut, lerp, outCubic, rr, text } from './draw';
import { clipAt, keptWords, toTimeline } from './timeline';
import { defaults, fxById, scratch } from './effects';
import { drawCaptions, lines } from './captions';

export interface MediaFrames { frame(src: string): { img: CanvasImageSource; w: number; h: number } | null; mask(src: string): CanvasImageSource | null }
type Active = { fx: Fx; def: FxDef; start: number };
type Cache = { lines: Line[]; fx: Active[]; heads: Map<string, Head> };

/* Edits replace the doc object, so everything derived from it can hang off the object itself. */
const caches = new WeakMap<Doc, Cache>();
function cacheOf(d: Doc): Cache {
  let q = caches.get(d);
  if (!q) {
    const fx: Active[] = [];
    for (const f of d.fx) { const def = fxById(f.kind), at = def && toTimeline(d, f.src, f.t); if (def && at) fx.push({ fx: f, def, start: at.T }); }
    q = { lines: lines(keptWords(d), Math.max(1, d.style.caption.perLine)), fx: fx.sort((a, b) => a.start - b.start), heads: new Map() };
    caches.set(d, q);
  }
  return q;
}
export function activeFx(doc: Doc, T: number): Active[] { return cacheOf(doc).fx.filter((f) => T >= f.start - 1e-6 && T < f.start + f.fx.dur); }
export function usesMask(doc: Doc): boolean { return doc.fx.some((f) => fxById(f.kind)?.needsMask); }
export function needed(doc: Doc, T: number): { src: string; t: number }[] {
  const h = clipAt(doc, T), out = h ? [{ src: h.clip.src, t: h.t }] : [];
  for (const a of activeFx(doc, T)) {
    const id = a.def.params.some((p) => p.type === 'source') ? String(a.fx.p.src ?? '') : '', s = id && doc.sources.find((x) => x.id === id);
    if (s && !out.some((x) => x.src === id)) out.push({ src: id, t: s.kind === 'image' ? 0 : clamp(T - a.start, 0, Math.max(0, s.dur - 0.05)) });
  }
  return out;
}

/* ---------- reused scratch canvases ---------- */
const pool = new Map<string, NonNullable<ReturnType<typeof scratch>>>();
function layer(name: string, w: number, h: number) {
  w = Math.max(1, Math.round(w)); h = Math.max(1, Math.round(h));
  let s = pool.get(name);
  if (!s) { const n = scratch(w, h); if (!n) return null; pool.set(name, (s = n)); }
  if (s.cv.width !== w || s.cv.height !== h) { s.cv.width = w; s.cv.height = h; }
  const c = s.c; c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1; c.globalCompositeOperation = 'source-over'; c.clearRect(0, 0, w, h);
  return s;
}

/* ---------- where the head is ---------- */
export const DEFAULT_HEAD: Head = { x: 0.5, y: 0.32, w: 0.34, top: 0.16 };
const WIDE_HEAD: Head = { x: 0.5, y: 0.4, w: 0.18, top: 0.14 };
/** Reads the head off a small copy of the mask. A head is about as tall as 1.5 of its widths, so its width is the
 *  run found where the depth below the hair line first passes 0.58 of that run; hair and shoulders further
 *  down don't matter. In footage coordinates. */
export function readHead(mask: CanvasImageSource, w: number, h: number): Head | null {
  const mw = 48, mh = Math.max(8, Math.round((48 * h) / w)), s = layer('head', mw, mh); if (!s) return null;
  try {
    s.c.drawImage(mask, 0, 0, mw, mh); const d = s.c.getImageData(0, 0, mw, mh).data; let top = -1;
    for (let y = 0; y < mh; y++) {
      let a = -1, b = -1, m = 0; for (let x = 0; x < mw; x++) if (d[(y * mw + x) * 4 + 3] > 128) { if (a < 0) a = x; b = x; m++; }
      if (m < 3) { top = -1; continue; }
      if (top < 0) top = y;
      const run = b - a + 1; if (y - top < run * 0.58) continue;
      const fw = clamp((run * 0.95) / mw, 0.06, 0.6), tp = top / mh;
      return { x: clamp((a + b + 1) / 2 / mw, 0.1, 0.9), y: clamp(tp + (fw * mw * 0.85) / mh, 0.06, 0.85), w: fw, top: tp };
    }
  } catch { /* a tainted canvas cannot be read */ }
  return null;
}
/** One reading per quarter second of the take, eased from the reading before it. */
function headAt(q: Cache, src: string, t: number, read: () => Head | null): Head | null {
  const i = Math.floor(t / 0.25), key = `${src}:${i}`; let h = q.heads.get(key);
  if (!h) { const r = read(); if (!r) return null; q.heads.set(key, (h = r)); }
  const p = q.heads.get(`${src}:${i - 1}`); if (!p) return h;
  const k = inOut(t / 0.25 - i); return { x: lerp(p.x, h.x, k), y: lerp(p.y, h.y, k), w: lerp(p.w, h.w, k), top: lerp(p.top, h.top, k) };
}

function grade(c: Ctx, W: number, H: number, id: string, amt: number) {
  const a = clamp(amt); if (!a || id === 'none') return;
  const on = (m: GlobalCompositeOperation, f: string, k: number) => { c.globalCompositeOperation = m; c.globalAlpha = k * a; c.fillStyle = f; c.fillRect(0, 0, W, H); };
  // the picture blended with itself: more contrast and colour without amplifying compression noise
  const self = (k: number) => { c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.globalCompositeOperation = 'soft-light'; c.globalAlpha = k * a; c.drawImage(c.canvas, 0, 0); c.restore(); };
  c.save();
  if (id === 'warm') { on('soft-light', '#FFA24A', 0.42); on('multiply', '#FFF1DC', 0.6); }
  else if (id === 'cool') { on('soft-light', '#3F86FF', 0.36); on('multiply', '#E6F0FF', 0.6); }
  else if (id === 'punch') { self(0.6); on('soft-light', '#FFFFFF', 0.14); }
  else if (id === 'mono') { on('saturation', '#808080', 1); on('overlay', '#7C7C7C', 0.45); }
  else if (id === 'film') { on('soft-light', '#E8B27A', 0.34); on('lighten', '#1D2436', 0.75); on('multiply', '#FBF3E6', 0.6); }
  else if (id === 'dusk') { on('multiply', '#8E9BD0', 0.55); on('soft-light', '#FF8A5C', 0.3); on('lighten', '#141B38', 0.6); }
  c.restore();
}

export const COBALT = '#1F4BFF', MANGO = '#FFB000';
function watermark(c: Ctx, W: number, H: number) {
  const u = Math.min(W, H) / 1080, s = 25 * u, x = W - 48 * u, y = 62 * u;
  c.save(); c.globalAlpha = 0.92; c.shadowColor = 'rgba(4,10,22,.55)'; c.shadowBlur = 9 * u; font(c, 42 * u, F.head, 800); text(c, 'suku', x, y, '#FFFFFF', 'right');
  const bx = x - c.measureText('suku').width - 54 * u; c.fillStyle = MANGO; rr(c, bx + 13 * u, y - 5 * u, s, s, 5 * u); c.fill(); c.shadowColor = 'transparent'; c.fillStyle = COBALT; rr(c, bx, y - 20 * u, s, s, 5 * u); c.fill(); c.restore();
}

export function renderFrame(c: Ctx, W: number, H: number, doc: Doc, T: number, media: MediaFrames, o: { watermark?: boolean } = {}): void {
  const q = cacheOf(doc), st = doc.style, hit = clipAt(doc, T), src = hit?.clip.src ?? '', fr = hit ? media.frame(src) : null;
  const act = activeFx(doc, T), mask = hit && act.length ? media.mask(src) : null;
  const family = `"${st.font}", system-ui, sans-serif`;
  c.save(); c.fillStyle = '#0B1526'; c.fillRect(0, 0, W, H);

  // head in footage coordinates, then on screen
  const raw = (fr && mask && headAt(q, src, hit!.t, () => readHead(mask, fr.w, fr.h))) || null;
  const room: { y: number; cap?: number } = { y: st.caption.on ? st.caption.y : 1 };
  const envs = act.map((a) => {
    const t = clamp(T - a.start, 0, a.fx.dur), dur = a.fx.dur, i = Math.min(0.35, dur * 0.3), out = Math.min(0.28, dur * 0.25);
    const id = a.def.params.some((p) => p.type === 'source') ? String(a.fx.p.src ?? '') : '';
    const e: FxEnv = { c, W, H, p: { ...defaults(a.def), ...a.fx.p }, k: clamp(t / dur), t, dur, io: outCubic(t / i) * outCubic((dur - t) / out), head: DEFAULT_HEAD, accent: st.accent, ink: st.ink, font: family, handle: doc.handle, room, insert: id ? media.frame(id) : null, person: null };
    return { a, e };
  });

  // footage: cover-fit to the frame or to the layout's rect, then the cameras
  const lay = envs.find((x) => x.a.def.frame), rect = lay ? lay.a.def.frame!(lay.e) : { x: 0, y: 0, w: W, h: H, r: 0 };
  const fw = fr?.w || 1080, fh = fr?.h || 1920, s0 = Math.max(rect.w / fw, rect.h / fh), dw = fw * s0, dh = fh * s0;
  const seen: Head = raw ?? (fw > fh ? WIDE_HEAD : DEFAULT_HEAD), into = lay ? lay.e.io : 0;
  // a fixed crop for the plain frame, so nothing jumps when an effect starts; layouts ease towards the real head
  const hy = lerp(0.36, seen.y, into), hx = lerp(0.5, seen.x, into);
  const ox = rect.x + clamp(rect.w / 2 - hx * dw, rect.w - dw, 0), oy = rect.y + clamp(rect.h * 0.42 - hy * dh, rect.h - dh, 0);
  let z = 1, mx = 0, my = 0, rot = 0;
  const base: Head = { x: (ox + seen.x * dw) / W, y: (oy + seen.y * dh) / H, w: (seen.w * dw) / W, top: (oy + seen.top * dh) / H };
  for (const x of envs) { x.e.head = base; const m = x.a.def.camera?.(x.e); if (m) { z *= m.z; mx += m.x; my += m.y; rot += m.r; } }
  const fx = base.x * W, fy = base.y * H;
  let X = fx + z * (ox - fx) + mx * rect.w, Y = fy + z * (oy - fy) + my * rect.h; const zw = dw * z, zh = dh * z;
  X = clamp(X, rect.x + rect.w - zw, rect.x); Y = clamp(Y, rect.y + rect.h - zh, rect.y);
  const px = (v: number) => (X + ((v * W - ox) / dw) * zw) / W, py = (v: number) => (Y + ((v * H - oy) / dh) * zh) / H;
  const head: Head = { x: px(base.x), y: py(base.y), w: base.w * z, top: py(base.top) };

  // paint footage + grade on its own layer at the output's real pixel size, so the cut-out carries the grade
  const sc = clamp(Math.abs(c.getTransform().a) || 1, 0.05, 2), needPerson = !!mask && envs.some((x) => x.a.def.layer === 'behind');
  const clipRect = (g: Ctx) => { rr(g, rect.x, rect.y, rect.w, rect.h, rect.r); g.clip(); };
  const place = (g: Ctx, img: CanvasImageSource) => { if (rot) { g.translate(rect.x + rect.w / 2, rect.y + rect.h / 2); g.rotate(rot); g.translate(-rect.x - rect.w / 2, -rect.y - rect.h / 2); } g.drawImage(img, X, Y, zw, zh); };
  if (lay) { c.save(); lay.a.def.bg?.(lay.e); c.restore(); }
  const graded = st.grade !== 'none' && st.gradeAmount > 0;
  let person: CanvasImageSource | null = null;
  const paint = (g: Ctx) => { g.save(); clipRect(g); if (fr) { g.save(); place(g, fr.img); g.restore(); } else { g.fillStyle = '#16233A'; g.fillRect(rect.x, rect.y, rect.w, rect.h); } if (graded) grade(g, W, H, st.grade, st.gradeAmount); g.restore(); };
  const shot = needPerson ? layer('shot', W * sc, H * sc) : null;
  if (shot && fr) {
    shot.c.scale(sc, sc); paint(shot.c); c.drawImage(shot.cv, 0, 0, W, H);
    const cut = layer('cut', W * sc, H * sc);
    if (cut) { cut.c.scale(sc, sc); cut.c.save(); clipRect(cut.c); place(cut.c, mask!); cut.c.restore(); cut.c.globalCompositeOperation = 'source-in'; cut.c.drawImage(shot.cv, 0, 0, W, H); cut.c.globalCompositeOperation = 'source-over'; person = cut.cv; }
  } else paint(c);

  let shades = 0;
  const shade = (color: string) => {
    const s = person && layer(`shade${shades++}`, W * sc, H * sc); if (!s) return null;
    s.c.drawImage(person!, 0, 0); s.c.globalCompositeOperation = 'source-in'; s.c.fillStyle = color; s.c.fillRect(0, 0, s.cv.width, s.cv.height); s.c.globalCompositeOperation = 'source-over'; return s.cv;
  };
  const run = (x: (typeof envs)[number], dim = 1) => { if (!x.a.def.draw) return; c.save(); c.globalAlpha = dim; x.a.def.draw({ ...x.e, head, person, shade }); c.restore(); };
  const behind = envs.filter((x) => x.a.def.layer === 'behind');
  if (behind.length) {
    c.save(); if (lay) clipRect(c); for (const x of behind) run(x, person ? 1 : 0.4); c.restore();
    if (person) c.drawImage(person, 0, 0, W, H);
  }
  for (const x of envs) if (x.a.def.layer === 'full') run(x);
  for (const x of envs) if (x.a.def.layer === 'over' || x.a.def.layer === 'camera') run(x);

  // captions step aside for layouts and for overlays that need their place
  let dx = 0, dy = 0; const cap = lay?.a.def.capAt?.(lay.e);
  if (cap) { dx = (cap.x - 0.5) * lay!.e.io; dy = (cap.y - st.caption.y) * lay!.e.io; }
  else if (room.cap !== undefined) { const io = Math.max(...envs.filter((x) => x.a.def.layer === 'over').map((x) => x.e.io)); dy = (room.cap - st.caption.y) * (room.cap < 0.5 ? (io > 0.4 ? 1 : 0) : io); }
  c.save(); if (dx) c.translate(dx * W, 0); drawCaptions(c, W, H, T, q.lines, st.caption, dy); c.restore();
  if (o.watermark) watermark(c, W, H);
  c.restore();
}
