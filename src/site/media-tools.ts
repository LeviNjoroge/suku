import { speechRegions } from '../engine/timeline';
export type Heard = { name: string; dur: number; peaks: number[] };
const RATE = 50;
/** Decode a file on this device and keep only its loudness, 50 readings a second. */
export async function hear(blob: Blob, name: string): Promise<Heard> {
  if (blob.size > 600e6) throw new Error('That file is over 600 MB, which is more than this page can open. Try a shorter clip or the audio on its own.');
  const ctx = new OfflineAudioContext(1, 1, 16000); let buf: AudioBuffer;
  try { buf = await ctx.decodeAudioData(await blob.arrayBuffer()); }
  catch { throw new Error('This browser could not read the sound in that file. Try an MP4, M4A, MP3 or WAV.'); }
  const n = Math.max(1, Math.round(buf.duration * RATE)), step = buf.length / n, peaks = new Array<number>(n).fill(0);
  for (let ch = 0; ch < buf.numberOfChannels; ch++) { const x = buf.getChannelData(ch); for (let i = 0; i < n; i++) { let m = peaks[i]; for (let j = Math.floor(i * step); j < Math.min(x.length, (i + 1) * step); j++) { const v = Math.abs(x[j]); if (v > m) m = v; } peaks[i] = m; } }
  if (Math.max(0, ...peaks.slice(0, 200000)) < 0.002) throw new Error('There is no sound in that file, so there are no pauses to measure.');
  return { name, dur: buf.duration, peaks };
}
/** Stretches of speech, joined where their padding touches. */
export function speech(h: Heard, gap: number): [number, number][] {
  const out: [number, number][] = [];
  for (const [a, b] of speechRegions(h.peaks, h.dur, gap)) { const p = out[out.length - 1]; if (p && a <= p[1]) p[1] = Math.max(p[1], b); else out.push([a, b]); }
  return out;
}
export function save(name: string, text: string, type = 'text/plain') {
  const a = document.createElement('a'), u = URL.createObjectURL(new Blob([text], { type: `${type};charset=utf-8` }));
  a.href = u; a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 2000);
}
export const clock = (t: number, sep = ',') => { const ms = Math.max(0, Math.round(t * 1000)), p = (n: number, l = 2) => String(n).padStart(l, '0'); return `${p(Math.floor(ms / 3600000))}:${p(Math.floor(ms / 60000) % 60)}:${p(Math.floor(ms / 1000) % 60)}${sep}${p(ms % 1000, 3)}`; };
export const short = (t: number) => (t < 60 ? `${t.toFixed(1)}s` : `${Math.floor(t / 60)}m ${Math.round(t % 60)}s`);
