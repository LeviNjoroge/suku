/** Small canvas toolkit shared by captions and effects. */
export type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
export type Img = CanvasImageSource;
export type Rect = { x: number; y: number; w: number; h: number };

export const clamp = (x: number, a = 0, b = 1) => Math.max(a, Math.min(b, x));
export const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
export const outCubic = (k: number) => 1 - Math.pow(1 - clamp(k), 3);
export const inCubic = (k: number) => Math.pow(clamp(k), 3);
export const inOut = (k: number) => { k = clamp(k); return k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2; };
export const outExpo = (k: number) => (k >= 1 ? 1 : 1 - Math.pow(2, -10 * clamp(k)));
export const outBack = (k: number, s = 1.6) => { k = clamp(k) - 1; return 1 + (s + 1) * k * k * k + s * k * k; };
export const rand = (n: number) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

export const F = {
  body: '"Instrument Sans Variable", system-ui, sans-serif',
  head: '"Bricolage Grotesque Variable", system-ui, sans-serif',
  tall: 'Anton, Impact, sans-serif', wide: '"Archivo Black", system-ui, sans-serif',
  serif: '"DM Serif Display", Georgia, serif', brush: '"Caveat Brush", cursive',
  mono: '"Space Mono", monospace', poster: '"Bebas Neue", Impact, sans-serif', round: '"Baloo 2", system-ui, sans-serif',
};
export const FONT_LIST = ['Bricolage Grotesque Variable', 'Instrument Sans Variable', 'Anton', 'Archivo Black', 'DM Serif Display', 'Caveat Brush', 'Space Mono', 'Bebas Neue', 'Baloo 2'];

export function rr(c: Ctx, x: number, y: number, w: number, h: number, r: number) {
  c.beginPath(); c.roundRect(x, y, w, h, Math.max(0, Math.min(r, w / 2, h / 2)));
}
export function card(c: Ctx, r: Rect, rad: number, fill: string, shadow = 0.28) {
  c.save();
  if (shadow) { c.shadowColor = `rgba(6,14,28,${shadow})`; c.shadowBlur = rad * 1.4; c.shadowOffsetY = rad * 0.45; }
  c.fillStyle = fill; rr(c, r.x, r.y, r.w, r.h, rad); c.fill(); c.restore();
}
export const font = (c: Ctx, size: number, fam: string, weight: number | string = 700) => { c.font = `${weight} ${size}px ${fam}`; };

/** Largest size at which the text fits the width. */
export function fit(c: Ctx, s: string, max: number, size: number, fam: string, weight: number | string = 700) {
  font(c, size, fam, weight);
  const w = c.measureText(s).width;
  if (w > max) { size *= max / w; font(c, size, fam, weight); }
  return size;
}
export function wrap(c: Ctx, s: string, max: number): string[] {
  const out: string[] = [];
  for (const para of String(s).split('\n')) {
    let line = '';
    for (const w of para.split(/\s+/)) {
      const t = line ? `${line} ${w}` : w;
      if (line && c.measureText(t).width > max) { out.push(line); line = w; } else line = t;
    }
    out.push(line);
  }
  return out;
}
/** Wrap, shrinking until it fits in `lines`. Returns the lines and the size used. */
export function wrapFit(c: Ctx, s: string, max: number, size: number, lines: number, fam: string, weight: number | string = 700) {
  for (let i = 0; i < 14; i++) {
    font(c, size, fam, weight);
    const l = wrap(c, s, max);
    if (l.length <= lines && l.every((x) => c.measureText(x).width <= max * 1.01)) return { lines: l, size };
    size *= 0.9;
  }
  return { lines: wrap(c, s, max).slice(0, lines), size };
}
export function text(c: Ctx, s: string, x: number, y: number, fill: string, align: CanvasTextAlign = 'center', base: CanvasTextBaseline = 'middle') {
  c.textAlign = align; c.textBaseline = base; c.fillStyle = fill; c.fillText(s, x, y);
}
export function outlined(c: Ctx, s: string, x: number, y: number, fill: string, stroke: string, w: number, align: CanvasTextAlign = 'center') {
  c.textAlign = align; c.textBaseline = 'middle'; c.lineJoin = 'round'; c.miterLimit = 2;
  c.strokeStyle = stroke; c.lineWidth = w; c.strokeText(s, x, y); c.fillStyle = fill; c.fillText(s, x, y);
}
export const list = (s: unknown) => String(s ?? '').split('|').map((x) => x.trim()).filter(Boolean);
/** Black or white, whichever reads on this colour. */
export function on(hex: string) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex); if (!m) return '#fff';
  const n = parseInt(m[1], 16), l = [n >> 16, (n >> 8) & 255, n & 255].map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * l[0] + 0.7152 * l[1] + 0.0722 * l[2] > 0.36 ? '#0B1526' : '#FFFFFF';
}
export const alpha = (hex: string, a: number) => {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex); if (!m) return hex;
  const n = parseInt(m[1], 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`;
};
export function check(c: Ctx, x: number, y: number, s: number, k: number, col: string) {
  c.save(); c.strokeStyle = col; c.lineWidth = s * 0.17; c.lineCap = 'round'; c.lineJoin = 'round';
  c.beginPath(); c.moveTo(x - s * 0.32, y + s * 0.02);
  const a = clamp(k * 2), b = clamp(k * 2 - 1);
  c.lineTo(lerp(x - s * 0.32, x - s * 0.08, a), lerp(y + s * 0.02, y + s * 0.26, a));
  if (b > 0) c.lineTo(lerp(x - s * 0.08, x + s * 0.36, b), lerp(y + s * 0.26, y - s * 0.26, b));
  c.stroke(); c.restore();
}
export function pathPart(c: Ctx, pts: [number, number][], k: number) {
  const n = Math.max(1, Math.floor((pts.length - 1) * clamp(k)));
  c.beginPath(); c.moveTo(...pts[0]);
  for (let i = 1; i <= n; i++) c.lineTo(...pts[i]);
  c.stroke();
}
