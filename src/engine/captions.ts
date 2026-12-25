import type { CaptionStyle } from './types';
import type { TWord } from './timeline';
import { Ctx, F, alpha, clamp, font, lerp, on, outBack, outCubic, outExpo, outlined, rand, rr, text } from './draw';

export type Line = { words: TWord[]; A: number; B: number };

/** Break speech into caption lines at punctuation, breaths and length. */
export function lines(words: TWord[], perLine: number, maxChars = 22): Line[] {
  const out: Line[] = [];
  let cur: TWord[] = [];
  const flush = () => { if (cur.length) out.push({ words: cur, A: cur[0].A, B: cur[cur.length - 1].B }); cur = []; };
  for (const w of words) {
    const p = cur[cur.length - 1];
    if (p && (cur.length >= perLine || w.A - p.B > 0.5 || /[.!?…,;:]$/.test(p.text) || cur.reduce((n, x) => n + x.text.length + 1, 0) + w.text.length > maxChars)) flush();
    cur.push(w);
  }
  flush();
  out.forEach((l, i) => { const n = out[i + 1]; l.B = n ? Math.min(l.B + 0.6, n.A) : l.B + 0.4; });
  return out;
}

type Env = { c: Ctx; W: number; H: number; t: number; line: Line; s: CaptionStyle; x: number; y: number; u: number; max: number };
type Tok = { w: TWord; s: string; x: number; y: number; wd: number; k: number; active: boolean; said: boolean };
type Def = { id: string; name: string; note: string; free?: boolean; draw: (e: Env) => void };

const clean = (s: string) => s.replace(/[.,;:]$/, '');

/** Place the words of a line centred on x, wrapping when too wide. */
function layout(e: Env, size: number, fam: string, weight: number | string, gap = 0.26, tweak?: (w: TWord) => number): { toks: Tok[]; lh: number; w: number; h: number; size: number } {
  const { c, line, s, t } = e;
  const str = (w: TWord) => { const v = clean(w.text); return s.upper ? v.toLocaleUpperCase() : v; };
  let rows: { w: TWord; s: string; wd: number; m: number }[][] = [];
  for (let i = 0; i < 8; i++) {
    rows = [[]]; let x = 0;
    for (const w of line.words) {
      const m = tweak?.(w) ?? 1; font(c, size * m, fam, weight);
      const wd = c.measureText(str(w)).width, g = x ? size * gap : 0;
      if (x && x + g + wd > e.max) { rows.push([]); x = 0; }
      rows[rows.length - 1].push({ w, s: str(w), wd, m }); x += (x ? size * gap : 0) + wd;
    }
    if (rows.length <= 2 && rows.every((r) => r.reduce((n, q) => n + q.wd, 0) + (r.length - 1) * size * gap <= e.max)) break;
    size *= 0.88;
  }
  const lh = size * 1.14, toks: Tok[] = []; let W = 0;
  rows.forEach((r, ri) => {
    const rw = r.reduce((n, q) => n + q.wd, 0) + (r.length - 1) * size * gap; W = Math.max(W, rw);
    let x = e.x - rw / 2; const y = e.y + (ri - (rows.length - 1) / 2) * lh;
    for (const q of r) {
      toks.push({ w: q.w, s: q.s, x: x + q.wd / 2, y, wd: q.wd, k: clamp((t - q.w.A) / 0.22), active: t >= q.w.A && t < q.w.B + 0.05, said: t >= q.w.A });
      x += q.wd + size * gap;
    }
  });
  return { toks, lh, w: W, h: rows.length * lh, size };
}
const at = (c: Ctx, x: number, y: number, sc: number, rot: number, fn: () => void) => { c.save(); c.translate(x, y); c.rotate(rot); c.scale(sc, sc); fn(); c.restore(); };
const soft = (c: Ctx, u: number) => { c.shadowColor = 'rgba(4,10,22,.55)'; c.shadowBlur = u * 0.35; c.shadowOffsetY = u * 0.06; };

export const CAPTIONS: Def[] = [
  { id: 'steady', name: 'Steady', note: 'Clean bold words; the one being said takes your colour.', free: true, draw: (e) => {
    const L = layout(e, e.u, F.head, 800); font(e.c, L.size, F.head, 800); soft(e.c, e.u);
    for (const k of L.toks) text(e.c, k.s, k.x, k.y, k.active || k.w.hl ? e.s.accent : e.s.color);
  } },
  { id: 'marker', name: 'Marker', note: 'A highlighter sweeps under each word as it lands.', free: true, draw: (e) => {
    const L = layout(e, e.u * 0.95, F.head, 800, 0.36); const c = e.c;
    for (const k of L.toks) { if (!k.said) continue; c.fillStyle = e.s.accent; const w = k.wd + L.size * 0.24; c.save(); c.translate(k.x, k.y); c.rotate(-0.012); c.fillRect(-w / 2, -L.size * 0.5, w * outCubic(k.k), L.size * 1.02); c.restore(); }
    font(c, L.size, F.head, 800); for (const k of L.toks) { c.save(); if (!k.said) soft(c, e.u); text(c, k.s, k.x, k.y, k.said ? on(e.s.accent) : e.s.color); c.restore(); }
  } },
  { id: 'bounce', name: 'Bounce', note: 'Each word springs in with a thick outline.', free: true, draw: (e) => {
    const L = layout(e, e.u * 1.12, F.wide, 400, 0.24);
    for (const k of L.toks) if (k.said) at(e.c, k.x, k.y, lerp(0.4, 1, outBack(k.k, 2.4)), 0, () => { font(e.c, L.size, F.wide, 400); outlined(e.c, k.s, 0, 0, k.w.hl || k.active ? e.s.accent : e.s.color, '#0B1526', L.size * 0.2); });
  } },
  { id: 'tile', name: 'Tile', note: 'Words sit on solid tiles, like a sign being built.', draw: (e) => {
    const L = layout(e, e.u * 0.86, F.wide, 400, 0.42); const c = e.c;
    for (const k of L.toks) if (k.said) { const hot = k.active || k.w.hl; at(c, k.x, k.y + (1 - outCubic(k.k)) * L.size * 0.6, 1, 0, () => { c.globalAlpha = outCubic(k.k * 1.6); c.fillStyle = hot ? e.s.accent : '#0B1526'; c.fillRect(-k.wd / 2 - L.size * 0.17, -L.size * 0.55, k.wd + L.size * 0.34, L.size * 1.1); font(c, L.size, F.wide, 400); text(c, k.s, 0, L.size * 0.03, hot ? on(e.s.accent) : e.s.color); }); }
  } },
  { id: 'subtitle', name: 'Subtitle', note: 'A quiet strip for long talks and interviews.', free: true, draw: (e) => {
    const L = layout(e, e.u * 0.62, F.body, 600, 0.28); const c = e.c, p = L.size * 0.5;
    c.fillStyle = 'rgba(8,16,30,.78)'; rr(c, e.x - L.w / 2 - p, e.y - L.h / 2 - p * 0.55, L.w + p * 2, L.h + p * 1.1, L.size * 0.3); c.fill();
    font(c, L.size, F.body, 600); for (const k of L.toks) text(c, k.s, k.x, k.y, k.w.hl ? e.s.accent : e.s.color);
  } },
  { id: 'poster', name: 'Poster', note: 'Tall condensed capitals, one or two words at a time.', draw: (e) => {
    const L = layout({ ...e, s: { ...e.s, upper: true } }, e.u * 1.7, F.tall, 400, 0.2, (w) => (w.hl ? 1.25 : 1)); soft(e.c, e.u);
    for (const k of L.toks) if (k.said) at(e.c, k.x, k.y, lerp(1.25, 1, outExpo(k.k)), 0, () => { font(e.c, L.size * (k.w.hl ? 1.25 : 1), F.tall, 400); text(e.c, k.s, 0, 0, k.w.hl ? e.s.accent : e.s.color); });
  } },
  { id: 'column', name: 'Column', note: 'Serif lines with the key word set large in italics.', draw: (e) => {
    const L = layout(e, e.u * 0.98, F.serif, 400, 0.22, (w) => (w.hl ? 1.5 : 1)); soft(e.c, e.u);
    for (const k of L.toks) { e.c.globalAlpha = k.said ? outCubic(k.k) : 0; font(e.c, L.size * (k.w.hl ? 1.5 : 1), F.serif, k.w.hl ? 'italic 400' : 400); text(e.c, k.s, k.x, k.y, k.w.hl ? e.s.accent : e.s.color); }
  } },
  { id: 'chalk', name: 'Chalk', note: 'Hand-lettered words with a wobble and an underline.', draw: (e) => {
    const L = layout(e, e.u * 1.25, F.brush, 400, 0.24); const c = e.c, j = Math.floor(e.t * 6); soft(c, e.u);
    L.toks.forEach((k, i) => { if (!k.said) return; at(c, k.x + (rand(i + j) - 0.5) * 3, k.y, outBack(k.k), (rand(i + j * 3) - 0.5) * 0.05, () => { font(c, L.size, F.brush, 400); text(c, k.s, 0, 0, k.w.hl ? e.s.accent : e.s.color); if (k.w.hl || k.active) { c.strokeStyle = e.s.accent; c.lineWidth = L.size * 0.08; c.lineCap = 'round'; c.beginPath(); c.moveTo(-k.wd / 2, L.size * 0.5); c.quadraticCurveTo(0, L.size * 0.6, lerp(-k.wd / 2, k.wd / 2, outCubic(k.k)), L.size * 0.46); c.stroke(); } }); });
  } },
  { id: 'terminal', name: 'Terminal', note: 'Typed letter by letter with a block cursor.', draw: (e) => {
    const L = layout(e, e.u * 0.74, F.mono, 700, 0.6); const c = e.c, p = L.size * 0.5;
    c.fillStyle = 'rgba(8,16,30,.88)'; rr(c, e.x - L.w / 2 - p, e.y - L.h / 2 - p * 0.6, L.w + p * 2.6, L.h + p * 1.2, L.size * 0.18); c.fill(); font(c, L.size, F.mono, 700);
    let cx = 0, cy = 0; for (const k of L.toks) { if (!k.said) continue; const n = Math.ceil(k.s.length * clamp((e.t - k.w.A) / Math.max(0.12, (k.w.B - k.w.A) * 0.8))); const s = k.s.slice(0, n); text(c, s, k.x - k.wd / 2, k.y, k.w.hl ? e.s.accent : e.s.color, 'left'); cx = k.x - k.wd / 2 + c.measureText(s).width; cy = k.y; }
    if (cx && Math.floor(e.t * 3) % 2 === 0) { c.fillStyle = e.s.accent; c.fillRect(cx + L.size * 0.08, cy - L.size * 0.5, L.size * 0.5, L.size); }
  } },
  { id: 'slice', name: 'Slice', note: 'Words are cut in half and snap back together.', draw: (e) => {
    const L = layout(e, e.u * 1.2, F.wide, 400, 0.24); const c = e.c; soft(c, e.u);
    for (const k of L.toks) if (k.said) { const o = (1 - outExpo(k.k)) * L.size * 1.1; for (const h of [-1, 1]) { c.save(); c.beginPath(); c.rect(k.x - k.wd, h < 0 ? k.y - L.size : k.y, k.wd * 2, L.size); c.clip(); font(c, L.size, F.wide, 400); text(c, k.s, k.x + o * h, k.y, k.w.hl || k.active ? e.s.accent : e.s.color); c.restore(); } }
  } },
  { id: 'ladder', name: 'Ladder', note: 'Each word climbs up from below its line.', draw: (e) => {
    const L = layout(e, e.u * 1.05, F.head, 800); const c = e.c;
    for (const k of L.toks) { c.save(); c.beginPath(); c.rect(k.x - k.wd, k.y - L.lh * 0.56, k.wd * 2, L.lh * 1.12); c.clip(); font(c, L.size, F.head, 800); outlined(c, k.s, k.x, k.y + (1 - outExpo(k.said ? k.k : 0)) * L.lh * 1.2, k.w.hl ? e.s.accent : e.s.color, 'rgba(8,16,30,.85)', L.size * 0.1); c.restore(); }
  } },
  { id: 'stencil', name: 'Stencil', note: 'Outlined line that fills with colour as you speak.', draw: (e) => {
    const L = layout({ ...e, s: { ...e.s, upper: true } }, e.u * 1.15, F.wide, 400, 0.24); const c = e.c; font(c, L.size, F.wide, 400);
    for (const k of L.toks) { c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round'; c.lineWidth = L.size * 0.06; c.strokeStyle = e.s.color; c.strokeText(k.s, k.x, k.y); if (k.said) { const p = clamp((e.t - k.w.A) / Math.max(0.1, k.w.B - k.w.A)); c.save(); c.beginPath(); c.rect(k.x - k.wd / 2 - 4, k.y - L.size, (k.wd + 8) * p, L.size * 2); c.clip(); text(c, k.s, k.x, k.y, k.w.hl ? e.s.accent : e.s.color); c.restore(); } }
  } },
  { id: 'pebble', name: 'Pebble', note: 'Soft round letters on a rounded pill.', free: true, draw: (e) => {
    const L = layout(e, e.u * 0.92, F.round, 800, 0.26); const c = e.c, p = L.size * 0.5, k0 = outBack(clamp((e.t - e.line.A) / 0.25));
    at(c, e.x, e.y, k0, 0, () => { c.fillStyle = e.s.accent; rr(c, -L.w / 2 - p, -L.h / 2 - p * 0.3, L.w + p * 2, L.h + p * 0.6, L.h); c.fill(); c.translate(-e.x, -e.y); font(c, L.size, F.round, 800); for (const k of L.toks) text(c, k.s, k.x, k.y + L.size * 0.06, alpha(on(e.s.accent), k.said ? 1 : 0.35)); });
  } },
  { id: 'glow', name: 'Lamp', note: 'Words light up like a bulb warming.', draw: (e) => {
    const L = layout(e, e.u * 1.05, F.head, 700); const c = e.c; font(c, L.size, F.head, 700);
    for (const k of L.toks) { c.save(); if (k.said) { c.shadowColor = e.s.accent; c.shadowBlur = L.size * (0.3 + 0.7 * (1 - k.k) + (k.active ? 0.5 : 0)); } text(c, k.s, k.x, k.y, k.said ? (k.active ? '#FFFFFF' : e.s.color) : alpha(e.s.color, 0.28)); c.restore(); }
  } },
  { id: 'stack', name: 'Stack', note: 'One word per row, the key word filling the width.', draw: (e) => {
    const c = e.c, up = (s: string) => clean(s).toLocaleUpperCase(); const rows = e.line.words.slice(0, 4).map((w) => { font(c, 100, F.poster, 400); const wd = c.measureText(up(w.text)).width; const size = Math.min(e.u * (w.hl ? 2.6 : 1.5), (e.max / wd) * 100); return { w, size }; });
    const H = rows.reduce((n, r) => n + r.size * 0.92, 0); let y = e.y - H / 2; soft(c, e.u);
    for (const r of rows) { const k = clamp((e.t - r.w.A) / 0.2); y += r.size * 0.46; if (e.t >= r.w.A) at(c, e.x, y, lerp(0.7, 1, outBack(k)), 0, () => { font(c, r.size, F.poster, 400); text(c, up(r.w.text), 0, 0, r.w.hl ? e.s.accent : e.s.color); }); y += r.size * 0.46; }
  } },
  { id: 'ticket', name: 'Ticket', note: 'A torn paper strip with inked type.', draw: (e) => {
    const L = layout(e, e.u * 0.86, F.mono, 700, 0.5); const c = e.c, p = L.size * 0.55, x0 = e.x - L.w / 2 - p, y0 = e.y - L.h / 2 - p * 0.5, w = L.w + p * 2, h = L.h + p, n = Math.max(6, Math.round(w / (L.size * 0.36)));
    c.save(); c.translate(e.x, e.y); c.rotate(-0.018); c.translate(-e.x, -e.y); c.shadowColor = 'rgba(4,10,22,.4)'; c.shadowBlur = e.u * 0.3; c.fillStyle = '#FFFDF6'; c.beginPath(); c.moveTo(x0, y0); c.lineTo(x0 + w, y0); c.lineTo(x0 + w, y0 + h);
    for (let i = n; i >= 0; i--) c.lineTo(x0 + (w * i) / n, y0 + h + (i % 2 ? L.size * 0.16 : 0)); c.closePath(); c.fill(); c.shadowColor = 'transparent'; font(c, L.size, F.mono, 700);
    for (const k of L.toks) if (k.said) { if (k.w.hl) { c.fillStyle = e.s.accent; c.fillRect(k.x - k.wd / 2 - 6, k.y - L.size * 0.48, k.wd + 12, L.size * 0.96); } text(c, k.s, k.x, k.y, k.w.hl ? on(e.s.accent) : '#0B1526'); } c.restore();
  } },
];
export const captionById = (id: string) => CAPTIONS.find((c) => c.id === id) ?? CAPTIONS[0];

export function drawCaptions(c: Ctx, W: number, H: number, t: number, ls: Line[], s: CaptionStyle, shiftY = 0) {
  if (!s.on) return;
  const line = ls.find((l) => t >= l.A - 0.04 && t < l.B);
  if (!line) return;
  const u = Math.min(W, H * 0.62) * 0.082 * s.size;
  c.save();
  captionById(s.style).draw({ c, W, H, t, line, s, x: W / 2, y: clamp(s.y + shiftY, 0.08, 0.93) * H, u, max: W * 0.84 });
  c.restore();
}
