import type { Clip, Doc, Word } from './types';
import { uid } from './types';

export const duration = (d: Doc) => d.clips.reduce((n, c) => n + (c.b - c.a), 0);

export function clipAt(d: Doc, T: number): { clip: Clip; i: number; start: number; t: number } | null {
  let s = 0;
  for (let i = 0; i < d.clips.length; i++) {
    const c = d.clips[i], len = c.b - c.a;
    if (T < s + len || i === d.clips.length - 1) return { clip: c, i, start: s, t: Math.min(c.b, c.a + Math.max(0, T - s)) };
    s += len;
  }
  return null;
}

/** Source time to timeline time. If that moment was cut, the next kept moment of the same take. */
export function toTimeline(d: Doc, src: string, t: number): { T: number; exact: boolean } | null {
  let s = 0, next: number | null = null, nextGap = Infinity;
  for (const c of d.clips) {
    if (c.src === src) {
      if (t >= c.a - 1e-4 && t < c.b) return { T: s + Math.max(0, t - c.a), exact: true };
      if (c.a > t && c.a - t < nextGap) { nextGap = c.a - t; next = s; }
    }
    s += c.b - c.a;
  }
  return next === null ? null : { T: next, exact: false };
}

export const anchor = (d: Doc, T: number) => {
  const c = clipAt(d, T);
  return c ? { src: c.clip.src, t: c.t } : { src: d.sources[0]?.id ?? '', t: 0 };
};

export type TWord = Word & { A: number; B: number };
/** Words that survive the cut, with timeline times, in order. */
export function keptWords(d: Doc): TWord[] {
  const out: TWord[] = [];
  let s = 0;
  const bySrc = new Map<string, Word[]>();
  for (const w of d.words) (bySrc.get(w.src) ?? bySrc.set(w.src, []).get(w.src)!).push(w);
  for (const c of d.clips) {
    for (const w of bySrc.get(c.src) ?? []) {
      const mid = (w.a + w.b) / 2;
      if (mid >= c.a && mid < c.b) out.push({ ...w, A: s + Math.max(0, w.a - c.a), B: s + Math.min(c.b, w.b) - c.a });
    }
    s += c.b - c.a;
  }
  return out;
}

const PAD_IN = 0.07, PAD_OUT = 0.12;
const MIN = 0.08;

export const tidy = (clips: Clip[]) => {
  const out: Clip[] = [];
  for (const c of clips) {
    if (c.b - c.a < MIN) continue;
    const p = out[out.length - 1];
    if (p && p.src === c.src && Math.abs(p.b - c.a) < 0.015) p.b = c.b;
    else out.push({ ...c });
  }
  return out;
};

/** Rebuild clips from a set of words to keep; silences longer than `gap` are dropped. */
export function clipsFromWords(d: Doc, keep: (w: Word) => boolean, gap: number): Clip[] {
  const out: Clip[] = [];
  for (const c of d.clips) {
    const all = d.words.filter((w) => w.src === c.src && (w.a + w.b) / 2 >= c.a && (w.a + w.b) / 2 < c.b).sort((x, y) => x.a - y.a);
    if (!all.length) { if (!d.words.some((w) => w.src === c.src)) out.push(c); continue; }
    let cur: Clip | null = null;
    all.forEach((w, i) => {
      if (!keep(w)) { cur = null; return; }
      const prev = all[i - 1], next = all[i + 1];
      const lo = prev ? Math.min(w.a, (prev.b + w.a) / 2) : c.a;
      const hi = next ? Math.max(w.b, (w.b + next.a) / 2) : c.b;
      const a = Math.max(c.a, lo, w.a - PAD_IN), b = Math.min(c.b, hi, w.b + PAD_OUT);
      if (cur && prev && w.a - prev.b <= gap) cur.b = b;
      else { cur = { id: uid(), src: c.src, a, b }; out.push(cur); }
    });
  }
  return tidy(out);
}

const FILLERS = new Set(['um', 'umm', 'uh', 'uhh', 'erm', 'er', 'hmm', 'mmh', 'ah', 'eh', 'eeh', 'aah', 'äh', 'ähm', 'euh', 'eh…']);
export const norm = (s: string) => s.toLowerCase().normalize('NFKC').replace(/[^\p{L}\p{N}\p{M}'%]/gu, '');
export const isFiller = (s: string) => FILLERS.has(norm(s));

/** Abandoned starts: a phrase that is begun, dropped mid-sentence, then said again. Keeps the last go. */
export function findRestarts(words: Word[]): Set<string> {
  const drop = new Set<string>();
  const w = words.filter((x) => !isFiller(x.text));
  for (let i = 0; i < w.length; i++) {
    if (drop.has(w[i].id)) continue;
    for (let j = Math.min(i + 8, w.length - 2); j > i + 1; j--) {
      if (w[j].src !== w[i].src || w[j].a - w[i].a > 15) continue;
      let n = 0;
      while (i + n < j && j + n < w.length && norm(w[i + n].text) === norm(w[j + n].text)) n++;
      // People repeat phrases on purpose ("people like you, people like me"). It only counts as a false start
      // when the speaker broke off mid-phrase: a dash, or a clear pause with no punctuation that closes a thought.
      const prev = w[j - 1], dash = /(--|[-–—])$/.test(prev.text), closed = /[.!?…;:]["')]?$/.test(prev.text) || (/,$/.test(prev.text) && j - i > 1);
      const abandoned = dash || (!closed && w[j].a - prev.b >= 0.35);
      if (n >= 2 && abandoned) { for (let k = i; k < j; k++) drop.add(w[k].id); break; }
    }
  }
  return drop;
}

/** Remove a stretch of the timeline. */
export function cutRange(d: Doc, from: number, to: number): Clip[] {
  const out: Clip[] = [];
  let s = 0;
  for (const c of d.clips) {
    const len = c.b - c.a, a = s, b = s + len;
    if (to <= a || from >= b) out.push(c);
    else {
      if (from > a) out.push({ ...c, id: uid(), b: c.a + (from - a) });
      if (to < b) out.push({ ...c, id: uid(), a: c.a + (to - a) });
    }
    s += len;
  }
  return out.filter((c) => c.b - c.a >= 0.04);
}

export function splitAt(d: Doc, T: number): Clip[] {
  const h = clipAt(d, T);
  if (!h || T - h.start < MIN || h.start + (h.clip.b - h.clip.a) - T < MIN) return d.clips;
  const c = h.clip;
  return d.clips.flatMap((x) => (x === c ? [{ ...x, id: uid(), b: h.t }, { ...x, id: uid(), a: h.t }] : [x]));
}

/** No transcript? Find speech from loudness, so pauses can still be cut. */
export function speechRegions(peaks: number[], dur: number, minGap = 0.45): [number, number][] {
  if (!peaks.length) return [[0, dur]];
  const step = dur / peaks.length, sorted = [...peaks].sort((a, b) => a - b);
  const floor = sorted[Math.floor(sorted.length * 0.15)], top = sorted[Math.floor(sorted.length * 0.95)];
  const th = Math.max(0.012, floor + (top - floor) * 0.12);
  const out: [number, number][] = [];
  peaks.forEach((p, i) => {
    if (p < th) return;
    const t = i * step, last = out[out.length - 1];
    if (last && t - last[1] < minGap) last[1] = t + step; else out.push([t, t + step]);
  });
  return out.filter(([a, b]) => b - a > 0.12).map(([a, b]) => [Math.max(0, a - 0.08), Math.min(dur, b + 0.12)]);
}

/** Lay a pasted script over the parts where someone is speaking. */
export function alignScript(src: string, text: string, peaks: number[], dur: number): Word[] {
  const toks = text.trim().split(/\s+/).filter(Boolean);
  if (!toks.length) return [];
  const regs = speechRegions(peaks, dur, 0.25);
  const total = regs.reduce((n, [a, b]) => n + b - a, 0);
  const weight = (s: string) => Math.max(1, norm(s).length) + (/[.!?,]$/.test(s) ? 1.5 : 0.6);
  const sum = toks.reduce((n, t) => n + weight(t), 0);
  const at = (x: number) => { for (const [a, b] of regs) { if (x <= b - a) return a + x; x -= b - a; } return regs[regs.length - 1][1]; };
  let acc = 0;
  return toks.map((t) => {
    const a = at((acc / sum) * total + 1e-6); acc += weight(t);
    // a word never runs across a silence, so the pauses between regions stay visible and can be cut
    const end = regs.find(([x, y]) => a >= x - 1e-6 && a < y)?.[1] ?? a + 0.3;
    const b = Math.min(at((acc / sum) * total), end);
    return { id: uid(), src, a, b: b > a + 0.04 ? b : Math.min(a + 0.12, Math.max(end, a + 0.05)), text: t };
  });
}
