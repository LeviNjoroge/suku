import type { Doc } from './types';
import { duration, keptWords, toTimeline } from './timeline';

type Sound = { id: string; name: string; kind: 'hit' | 'bed'; note: string; free?: boolean };
type Gen = (sr: number) => Float32Array;
const TAU = Math.PI * 2;

const make = (sr: number, dur: number, f: (t: number, i: number) => number) => { const o = new Float32Array(Math.ceil(sr * dur)); for (let i = 0; i < o.length; i++) o[i] = f(i / sr, i); return o; };
/** Repeatable white noise, so an export is the same every time. */
const noise = (seed = 1) => { let s = (seed * 2654435761) >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 2147483648 - 1; }; };
/** State-variable filter: returns low, band and high outputs. */
const filt = (sr: number) => { let lo = 0, bd = 0; return (x: number, hz: number, q = 0.7) => { const f = 2 * Math.sin(Math.PI * Math.min(hz, sr / 7) / sr); lo += f * bd; const hi = x - lo - bd / q; bd += f * hi; return { lo, bd, hi }; }; };
const dec = (t: number, r: number) => Math.exp(-t * r);
const sine = (hz: number, t: number) => Math.sin(TAU * hz * t);
/** Phase of a tone sliding from a to b, fast at first. */
const slide = (a: number, b: number, rate: number, t: number) => TAU * (b * t + ((a - b) / rate) * (1 - Math.exp(-rate * t)));
const click = (t: number, at: number, r: number, n: () => number) => (t < at ? 0 : n() * dec(t - at, r));
const air = (dur: number, lo: number, hi: number, peak: number, seed: number): Gen => (sr) => { const n = noise(seed), f = filt(sr); return make(sr, dur, (t) => { const k = t / dur, e = k < peak ? (k / peak) ** 2 : ((1 - k) / (1 - peak)) ** 2; return f(n(), lo + (hi - lo) * Math.sin(k * Math.PI), 1.6).bd * e; }); };

const HITS: Record<string, Gen> = {
  click: (sr) => { const n = noise(3); return make(sr, 0.05, (t) => sine(2100, t) * dec(t, 190) + n() * dec(t, 700) * 0.4); },
  pop: (sr) => make(sr, 0.14, (t) => Math.sin(slide(260, 880, -14, t)) * dec(t, 34) * Math.min(1, t * 500)),
  tick: (sr) => make(sr, 0.06, (t) => (sine(3400, t) + 0.5 * sine(5150, t)) * dec(t, 130)),
  ding: (sr) => make(sr, 1.1, (t) => (sine(1318, t) * dec(t, 4.5) + 0.45 * sine(2637, t) * dec(t, 7) + 0.2 * sine(3560, t) * dec(t, 12)) * Math.min(1, t * 900)),
  thud: (sr) => { const n = noise(5), f = filt(sr); return make(sr, 0.4, (t) => Math.sin(slide(150, 46, 22, t)) * dec(t, 11) + f(n(), 420).lo * dec(t, 40) * 0.8); },
  paper: (sr) => { const n = noise(7), f = filt(sr); return make(sr, 0.26, (t) => f(n(), 3800 - t * 7000, 1).bd * (dec(t, 16) * (0.55 + 0.45 * Math.sin(t * 310)) + (t > 0.13 ? dec(t - 0.13, 38) * 0.7 : 0))); },
  swish: air(0.32, 900, 4600, 0.42, 9),
  whoosh: air(0.6, 220, 2100, 0.55, 11),
  shutter: (sr) => { const n = noise(13), f = filt(sr); return make(sr, 0.2, (t) => f(click(t, 0, 130, n) + click(t, 0.075, 85, n) * 0.85, 3100, 1.4).bd + sine(190, t) * dec(t, 60) * 0.3); },
  'type-key': (sr) => { const n = noise(15), f = filt(sr); return make(sr, 0.1, (t) => f(click(t, 0, 150, n) + click(t, 0.042, 240, n) * 0.4, 2300, 1.8).bd + sine(320, t) * dec(t, 75) * 0.35); },
  riser: (sr) => { const n = noise(17), f = filt(sr); return make(sr, 1.4, (t) => { const k = t / 1.4; return (f(n(), 300 + 5200 * k * k, 2.6).bd * 0.7 + Math.sin(slide(110, 620, -0.9, t)) * 0.18) * k * k * (k > 0.97 ? (1 - k) / 0.03 : 1); }); },
  'sub-drop': (sr) => make(sr, 1.1, (t) => Math.tanh(1.6 * Math.sin(slide(120, 34, 4.2, t))) * dec(t, 2.8) * Math.min(1, t * 160)),
  coin: (sr) => make(sr, 0.6, (t) => { const u = t < 0.075 ? t : t - 0.075, hz = t < 0.075 ? 1175 : 1760; return (sine(hz, u) + 0.35 * sine(hz * 2.01, u)) * dec(u, t < 0.075 ? 9 : 7) * Math.min(1, u * 1400); }),
  error: (sr) => make(sr, 0.3, (t) => { const on = t < 0.11 || (t > 0.15 && t < 0.29), hz = t < 0.13 ? 233 : 175; return on ? Math.tanh(3 * sine(hz, t)) * 0.6 * Math.min(1, ((t < 0.13 ? 0.11 : 0.29) - t) * 70) : 0; }),
  chime: (sr) => make(sr, 1.3, (t) => [523.3, 659.3, 784, 1046.5].reduce((s, hz, i) => { const u = t - i * 0.085; return u < 0 ? s : s + (sine(hz, u) + 0.25 * sine(hz * 3, u) * dec(u, 9)) * dec(u, 4.2) * Math.min(1, u * 600) * 0.4; }, 0)),
  stamp: (sr) => { const n = noise(19), f = filt(sr); return make(sr, 0.34, (t) => Math.sin(slide(210, 62, 34, t)) * dec(t, 17) + f(n(), 1300).lo * dec(t, 52) * 1.1 + (t > 0.09 ? n() * dec(t - 0.09, 70) * 0.09 : 0)); },
  bubble: (sr) => make(sr, 0.2, (t) => { const u = t < 0.08 ? t : t - 0.08; return Math.sin(slide(t < 0.08 ? 420 : 560, t < 0.08 ? 900 : 1250, -9, u)) * dec(u, 30) * Math.min(1, u * 400); }),
  zip: (sr) => { const n = noise(21), f = filt(sr); return make(sr, 0.34, (t) => { const k = t / 0.34; return f(n(), 1100 + 4200 * k, 3).bd * (0.35 + 0.65 * Math.abs(Math.sin(t * (260 + 420 * k)))) * Math.sin(k * Math.PI) ** 0.6; }); },
  marimba: (sr) => make(sr, 0.7, (t) => (sine(587.3, t) * dec(t, 7) + 0.35 * sine(2349, t) * dec(t, 26) + 0.12 * sine(5800, t) * dec(t, 60)) * Math.min(1, t * 1500)),
  kick: (sr) => make(sr, 0.36, (t) => Math.tanh(1.8 * Math.sin(slide(230, 48, 38, t))) * dec(t, 11)),
  snap: (sr) => { const n = noise(23), f = filt(sr); return make(sr, 0.16, (t) => f(click(t, 0, 90, n) * 0.5 + click(t, 0.011, 60, n), 1900, 2.6).bd); },
  glitch: (sr) => { const n = noise(25); let v = 0, hz = 400; return make(sr, 0.32, (t, i) => { if (i % Math.floor(sr * 0.026) === 0) { v = n(); hz = 180 + Math.abs(n()) * 2400; } return (Math.sign(sine(hz, t)) * 0.45 + n() * 0.25) * (v > -0.25 ? 1 : 0) * Math.min(1, (0.32 - t) * 40); }); },
  switch: (sr) => { const n = noise(27), f = filt(sr); return make(sr, 0.14, (t) => f(click(t, 0, 260, n), 1500, 2).bd + f(click(t, 0.05, 120, n), 800, 2).bd * 0.2 + sine(130, t) * dec(t, 38) * 0.6); },
};

/* ---------- music beds: small patterns written out as beats, wrapped so the end runs into the start ---------- */
const hz = (m: number) => 440 * 2 ** ((m - 69) / 12);
type Add = (beat: number, dur: number, f: (t: number) => number, gain: number) => void;
const bed = (bpm: number, beats: number, write: (add: Add, sr: number, beat: number) => void): Gen => (sr) => {
  const b = 60 / bpm, n = Math.round(beats * b * sr), o = new Float32Array(n);
  write((at, dur, f, g) => { const s = Math.round(at * b * sr), len = Math.min(n, Math.round(dur * sr)); for (let i = 0; i < len; i++) { const t = i / sr; o[(s + i) % n] += f(t) * g * Math.min(1, (len - i) / (sr * 0.02)); } }, sr, b);
  return o;
};
const pluck = (m: number, r = 5) => (t: number) => (sine(hz(m), t) + 0.4 * sine(hz(m) * 2, t) * dec(t, r) + 0.15 * sine(hz(m) * 3, t) * dec(t, r * 2)) * dec(t, r) * Math.min(1, t * 400);
const mallet = (m: number) => (t: number) => (sine(hz(m), t) * dec(t, 8) + 0.3 * sine(hz(m) * 4, t) * dec(t, 28)) * Math.min(1, t * 900);
const pad = (m: number, d: number) => (t: number) => (sine(hz(m), t) + 0.5 * sine(hz(m) * 1.003, t) + 0.25 * sine(hz(m) * 2.002, t)) * Math.sin(Math.PI * Math.min(1, t / d)) ** 0.8;
const bass = (m: number, r = 4) => (t: number) => Math.tanh(1.5 * sine(hz(m), t)) * dec(t, r) * Math.min(1, t * 200);
const drum = (r = 13) => (t: number) => Math.sin(slide(140, 46, 30, t)) * dec(t, r);
const hat = (seed: number, r = 70) => { const n = noise(seed); let p = 0; return (t: number) => { const x = n(), y = x - p; p = x; return y * 0.5 * dec(t, r); }; };
const brush = (sr: number, seed: number) => { const n = noise(seed), f = filt(sr); return (t: number) => f(n(), 1700, 1).bd * dec(t, 20); };

const BEDS: Record<string, Gen> = {
  porch: bed(84, 16, (a, sr) => { [[50, 57, 62, 66], [47, 54, 59, 62], [43, 50, 59, 62], [45, 52, 57, 61]].forEach((ch, i) => { a(i * 4, 1.8, bass(ch[0] - 12, 2.2), 0.4); [0, 1, 1.5, 2.5, 3].forEach((q, j) => a(i * 4 + q, 1.6, pluck(ch[(j * 2 + i) % 4] + 12, 3.4), 0.24)); a(i * 4 + 2, 0.3, brush(sr, i + 1), 0.16); }); }),
  market: bed(112, 24, (a) => { [[57, 60, 64], [53, 57, 60], [55, 59, 62]].forEach((ch, i) => { for (let r = 0; r < 2; r++) { const o = i * 8 + r * 4; a(o, 0.4, drum(), 0.5); a(o + 2.5, 0.3, drum(), 0.32); [0.5, 1, 1.75, 2.5, 3, 3.5].forEach((q, j) => a(o + q, 0.7, mallet(ch[(j + r + i) % 3] + (j % 4 === 3 ? 24 : 12)), 0.27)); a(o, 0.5, bass(ch[0] - 24, 5), 0.4); a(o + 1.5, 0.4, bass(ch[0] - 24, 6), 0.3); for (let k = 0; k < 8; k++) a(o + k / 2, 0.09, hat(k + 1, k % 2 ? 45 : 90), 0.14); } }); }),
  'late-bus': bed(72, 16, (a, sr, b) => { [[48, 55, 58, 63, 67], [44, 51, 60, 63, 67], [41, 56, 60, 63, 68], [43, 53, 59, 62, 65]].forEach((ch, i) => { ch.slice(1).forEach((m, j) => { a(i * 4 + j * 0.03, b * 3.6, pluck(m, 1.5), 0.16); a(i * 4 + 2.55 + j * 0.03, b * 1.2, pluck(m, 2.6), 0.09); }); a(i * 4, 1.4, bass(ch[0] - 12, 1.9), 0.42); a(i * 4, 0.4, drum(), 0.45); a(i * 4 + 2.4, 0.35, drum(), 0.32); [1, 3].forEach((q) => a(i * 4 + q, 0.3, brush(sr, i + q), 0.3)); for (let k = 0; k < 8; k++) a(i * 4 + k / 2 + (k % 2 ? 0.08 : 0), 0.08, hat(k + 4, 85), 0.09); }); }),
  runway: bed(124, 32, (a, sr) => { [45, 45, 41, 43].forEach((m, i) => { for (let q = 0; q < 8; q++) { const o = i * 8 + q; a(o, 0.35, drum(12), 0.55); a(o + 0.5, 0.22, bass(m - 12, 11), 0.4); a(o + 0.75, 0.18, bass(m, 14), 0.2); a(o + 0.5, 0.09, hat(q + 2, 48), 0.17); if (q % 2) a(o, 0.24, brush(sr, q), 0.3); if (q % 4 === 3) a(o + 0.5, 0.6, pluck(m + 31 - (q % 8 === 7 ? 2 : 0), 6), 0.16); } }); }),
  dawn: bed(60, 16, (a) => { [[52, 59, 64, 68], [49, 56, 64, 68], [45, 57, 61, 64], [47, 54, 59, 66]].forEach((ch, i) => { ch.forEach((m) => a(i * 4, 5.6, pad(m, 5.6), 0.15)); [1, 2.5].forEach((q, j) => a(i * 4 + q, 2.2, mallet(ch[3 - j] + 12), 0.13)); }); }),
  workshop: bed(100, 24, (a, sr) => { const mel = [67, 0, 71, 74, 0, 72, 69, 0, 66, 0, 69, 72, 0, 71, 67, 0]; for (let r = 0; r < 3; r++) { mel.forEach((m, j) => m && a(r * 8 + j / 2, 0.5, pluck(m + (r === 2 && j > 11 ? 5 : 0), 9), 0.25)); [43, 47, 50, 47, 45, 50, 38, 42].forEach((m, j) => a(r * 8 + j, 0.4, bass(m - (j % 4 ? 0 : 12), 6), 0.3)); for (let q = 0; q < 8; q++) { if (q % 2 === 0) a(r * 8 + q, 0.3, drum(), 0.4); else a(r * 8 + q, 0.2, brush(sr, q + 3), 0.25); a(r * 8 + q + 0.5, 0.06, hat(q + 9, 100), 0.13); } } }),
};

export const SOUNDS: Sound[] = [
  { id: 'click', name: 'Click', kind: 'hit', note: 'A light button press', free: true }, { id: 'pop', name: 'Pop', kind: 'hit', note: 'Something appears', free: true }, { id: 'tick', name: 'Tick', kind: 'hit', note: 'One step of a list', free: true },
  { id: 'ding', name: 'Ding', kind: 'hit', note: 'A clear bell', free: true }, { id: 'thud', name: 'Thud', kind: 'hit', note: 'A heavy landing', free: true }, { id: 'paper', name: 'Paper flick', kind: 'hit', note: 'A page turning' },
  { id: 'swish', name: 'Swish', kind: 'hit', note: 'A quick slide', free: true }, { id: 'whoosh', name: 'Whoosh', kind: 'hit', note: 'A big move', free: true }, { id: 'shutter', name: 'Shutter', kind: 'hit', note: 'A camera taking a picture', free: true },
  { id: 'type-key', name: 'Key press', kind: 'hit', note: 'One typewriter key' }, { id: 'riser', name: 'Riser', kind: 'hit', note: 'Builds to a reveal' }, { id: 'sub-drop', name: 'Low drop', kind: 'hit', note: 'A deep falling note' },
  { id: 'coin', name: 'Coin', kind: 'hit', note: 'Money or a small win', free: true }, { id: 'error', name: 'Wrong answer', kind: 'hit', note: 'Two low buzzes' }, { id: 'chime', name: 'Chime', kind: 'hit', note: 'Four rising notes', free: true },
  { id: 'stamp', name: 'Stamp', kind: 'hit', note: 'Ink on paper' }, { id: 'bubble', name: 'Bubble', kind: 'hit', note: 'A message arriving' }, { id: 'zip', name: 'Zip', kind: 'hit', note: 'A fast pull' },
  { id: 'marimba', name: 'Wood note', kind: 'hit', note: 'One warm mallet note' }, { id: 'kick', name: 'Kick', kind: 'hit', note: 'A single drum hit' }, { id: 'snap', name: 'Snap', kind: 'hit', note: 'Two fingers' },
  { id: 'glitch', name: 'Glitch', kind: 'hit', note: 'A broken signal' }, { id: 'switch', name: 'Light switch', kind: 'hit', note: 'Lights on or off' },
  { id: 'porch', name: 'Porch', kind: 'bed', note: 'Unhurried plucked strings, 84 bpm', free: true }, { id: 'market', name: 'Market day', kind: 'bed', note: 'Bright mallets and shaker, 112 bpm', free: true }, { id: 'late-bus', name: 'Late bus', kind: 'bed', note: 'Dusty chords and brushes, 72 bpm' },
  { id: 'runway', name: 'Runway', kind: 'bed', note: 'Driving bass pulse, 124 bpm' }, { id: 'dawn', name: 'Dawn', kind: 'bed', note: 'Slow held chords, no drums' }, { id: 'workshop', name: 'Workshop', kind: 'bed', note: 'A bouncy, curious tune, 100 bpm' },
];

const cache = new Map<string, Float32Array>();
/** Mono samples. Beds loop without a seam. */
export function renderSound(id: string, sr: number): Float32Array {
  const key = `${id}@${sr}`, hit = cache.get(key); if (hit) return hit;
  const g = HITS[id] ?? BEDS[id]; if (!g) return new Float32Array(0);
  const x = g(sr); let pk = 0; for (const v of x) pk = Math.max(pk, Math.abs(v));
  const k = pk > 0 ? (HITS[id] ? 0.9 : 0.8) / pk : 0; for (let i = 0; i < x.length; i++) x[i] = Number.isFinite(x[i]) ? x[i] * k : 0;
  cache.set(key, x); return x;
}

/** Leaves everything under 0.8 untouched and rounds off what is above it. */
const limit = (x: number) => { const a = Math.abs(x); return a <= 0.8 ? x : Math.sign(x) * (0.8 + 0.2 * Math.tanh((a - 0.8) / 0.2)); };

export function mixdown(doc: Doc, voices: Map<string, { sr: number; data: Float32Array }>, sr = 48000): { l: Float32Array; r: Float32Array } {
  const n = Math.max(1, Math.round(duration(doc) * sr)), voice = new Float32Array(n), l = new Float32Array(n), r = new Float32Array(n), fade = Math.round(0.006 * sr);
  let s = 0;
  for (const c of doc.clips) {
    const v = voices.get(c.src), i0 = Math.round(s * sr); s += c.b - c.a; const len = Math.min(n, Math.round(s * sr)) - i0; if (!v) continue;
    for (let i = 0; i < len; i++) { const p = (c.a + i / sr) * v.sr, j = Math.floor(p), a = v.data[j] ?? 0, b = v.data[j + 1] ?? a; voice[i0 + i] = (a + (b - a) * (p - j)) * Math.min(1, i / fade, (len - 1 - i) / fade); }
  }
  l.set(voice); r.set(voice);

  if (doc.style.sounds) for (const x of doc.sfx) {
    const at = toTimeline(doc, x.src, x.t), h = at && renderSound(x.sound, sr); if (!at || !h) continue; const i0 = Math.round(at.T * sr);
    for (let i = 0; i < h.length && i0 + i < n; i++) { l[i0 + i] += h[i] * x.gain; r[i0 + i] += h[i] * x.gain; }
  }

  const m = SOUNDS.some((x) => x.kind === 'bed' && x.id === doc.style.music) && doc.style.musicGain > 0 ? renderSound(doc.style.music, sr) : null;
  if (m?.length) {
    // where someone is talking, in 20 ms steps
    const hop = Math.max(1, Math.round(sr * 0.02)), talk = new Uint8Array(Math.ceil(n / hop) + 1), ws = keptWords(doc);
    if (ws.length) for (const w of ws) talk.fill(1, Math.max(0, Math.floor(((w.A - 0.15) * sr) / hop)), Math.ceil(((w.B + 0.3) * sr) / hop));
    else for (let k = 0; k < talk.length; k++) { let e = 0; const a = k * hop, b = Math.min(n, a + hop); for (let i = a; i < b; i++) e += voice[i] * voice[i]; if (Math.sqrt(e / Math.max(1, b - a)) > 0.012) talk.fill(1, Math.max(0, k - 4), Math.min(talk.length, k + 15)); }
    const down = 1 - Math.exp(-1 / (0.05 * sr)), up = 1 - Math.exp(-1 / (0.28 * sr)), wide = Math.round(0.011 * sr); let g = talk[0] ? 0.316 : 1;
    for (let i = 0; i < n; i++) {
      const want = talk[Math.floor(i / hop)] ? 0.316 : 1; g += (want - g) * (want < g ? down : up);
      const q = g * doc.style.musicGain * Math.min(1, i / (0.05 * sr), (n - 1 - i) / (0.7 * sr)), a = m[i % m.length], b = m[(i + m.length - wide) % m.length];
      l[i] += (a * 0.8 + b * 0.2) * q; r[i] += (a * 0.35 + b * 0.65) * q;
    }
  }
  for (let i = 0; i < n; i++) { l[i] = limit(l[i]); r[i] = limit(r[i]); }
  return { l, r };
}
