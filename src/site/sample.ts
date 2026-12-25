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
export const PEAKS = [4,61,39,4,5,10,5,6,5,7,55,15,3,28,59,64,49,50,56,33,7,36,14,9,63,3,0,94,81,56,6,7,12,11,16,43,75,82,20,0,0,0,4,28,9,45,12,35,56,52,51,16,2,5,34,55,45,1,0,1,19,16,7,6,16,51,43,1,8,34,16,5,8,4,0,47,29,2,0,26,18,41,19,9,32,41,35,11,14,14,10,35,40,9,20,24,100,65,23,23,61,67,13,22,33,30,0,8,12,11,12,18,56,34,37,30,17,17,11,12,41,33,7,22,3,41,24,10,13,6,4,19,16,2,23,31,30,9,12,32,4,2,45,41,96,29,63,99,19,10,39,75,8,16,96,5,16,69,54,81,17,18,12,16,17,6,30,77,19,0,1,9,7,10,5,8,13,6,6,6,3,5,8,12,79,88,76,84,83,35,45,28,47,35,28,15,36,25,29,67,58,65,43,63,98,63,12,12,11,21,34,97,61,16,25,24,39,71,33,40,25,23,22,11,25,83,47,36,31,34,22,33,91,28,49,25,100,63,36,9,9,34,33,11,12,37,18,11,23,54,12,13,14,0,28,25,53,13,3,2,2,10,34,18,35,49,32,37,45,16,30,30,46,100,74,6,29,32,21,15,38,51,75,55,34,13,6,20,94,85,26,21,8,79,24,23];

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

/** When a word is said in the take, for placing effects. */
export const saidAt = (word: string) => WORDS.find((w) => w.text.toLowerCase().startsWith(word))?.a ?? 1;
