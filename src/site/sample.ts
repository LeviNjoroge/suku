import take from '../../public/media/sample-take.json';
import type { Clip, Doc, Word } from '../engine/types';
import { emptyDoc } from '../engine/types';
import { clipsFromWords, findRestarts, isFiller, keptWords } from '../engine/timeline';

/** The bundled sample take, cut with the same functions the editor uses. */
export const DUR = take.dur;
export const WORDS: Word[] = take.words.map((w, i) => ({ id: `w${i}`, src: 'take', ...w }));
export const RESTARTS = findRestarts(WORDS);
export const FILLERS = new Set(WORDS.filter((w) => isFiller(w.text)).map((w) => w.id));
export type Rules = { pauses: boolean; fillers: boolean; restarts: boolean };
export const ALL: Rules = { pauses: true, fillers: true, restarts: true };

export function rawDoc(): Doc {
  const d = emptyDoc('Sample take');
  return { ...d, sources: [{ id: 'take', name: 'sample-take.mp4', kind: 'video', dur: DUR, w: take.w, h: take.h }], clips: [{ id: 'raw', src: 'take', a: 0, b: DUR }], words: WORDS };
}
export function cut(r: Rules = ALL): { clips: Clip[]; dur: number; dropped: Set<string> } {
  const dropped = new Set([...(r.fillers ? FILLERS : []), ...(r.restarts ? RESTARTS : [])]);
  const d = rawDoc();
  if (!r.pauses && !dropped.size) return { clips: d.clips, dur: DUR, dropped };
  const clips = clipsFromWords(d, (w) => !dropped.has(w.id), r.pauses ? d.style.gap : 99).map((c, i) => ({ ...c, id: `c${i}` }));
  return { clips, dur: clips.reduce((n, c) => n + c.b - c.a, 0), dropped };
}
export const CUT = cut();
export const cutDoc = (): Doc => ({ ...rawDoc(), clips: CUT.clips });
export const cutWords = () => keptWords(cutDoc());
export const secs = (n: number) => `${n.toFixed(1)}s`;

/** Loudness of the sample take, ten readings a second, 0 to 100. Measured from the file. */
export const PEAKS = [0,0,0,0,0,67,65,42,35,3,48,33,13,0,0,0,0,0,0,0,0,0,0,0,0,0,29,37,30,44,40,38,26,26,18,22,18,2,0,0,43,44,75,33,46,33,25,49,35,29,7,0,0,0,0,0,0,0,0,0,0,0,43,66,50,22,1,0,0,0,57,38,64,39,9,49,32,25,22,43,24,25,40,51,15,32,26,14,6,0,0,0,0,0,0,0,0,1,51,50,25,22,1,0,0,0,0,5,38,39,80,68,37,37,42,27,16,1,0,0,0,0,0,0,5,34,29,33,100,28,30,39,38,12,39,36,68,19,37,16,16,11,0,0,24,57,64,41,40,13,44,20,3,1,0,0,0,0,0,0,0,0,0,0,0,0,19,37,40,25,3,0,51,28,34,34,34,41,31,5,53,33,26,26,12,1,1,0,26,51,48,40,43,63,57,28,43,34,29,20,50,47,8,37,26,16,2,0,0,0,0,0,0,0,0,0,2,37,83,55,44,47,23,26,21,15,9,0,42,20,58,34,49,45,14,48,47,24,15,18,42,30,4,1,0,0,0,0,0,0,0,0,6,55,54,36,35,40,27,34,34,3,30,19,6,4,0,0,0,0,0,0,0,0];

/** Vertical bars for a stretch of the take, in a 0..1000 by 0..100 box. */
export function wave(a: number, b: number): string {
  const per = 4, n = Math.max(1, Math.round((b - a) * 10 * per / 2.6)); let d = '';
  for (let i = 0; i < n; i++) {
    const t = (a + ((i + 0.5) / n) * (b - a)) * 10, k = Math.floor(t), f = t - k;
    const v = (PEAKS[k] ?? 0) * (1 - f) + (PEAKS[k + 1] ?? 0) * f;
    const wob = 0.72 + 0.28 * Math.abs(Math.sin(t * 9.7)), h = Math.max(2.5, Math.min(92, v * 1.15 * wob));
    d += `M${(((i + 0.5) / n) * 1000).toFixed(1)} ${(50 - h / 2).toFixed(1)}V${(50 + h / 2).toFixed(1)}`;
  }
  return d;
}
