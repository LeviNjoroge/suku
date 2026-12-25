import type { Doc } from '@/engine/types';
import { mixdown } from '@/engine/sound';
/** Runs in a worker; falls back to the page when workers are not available. */
export type MixMsg = { id: number; do: 'voice'; src: string; sr: number; data: Float32Array } | { id: number; do: 'mix'; doc: Doc } | { id: number; do: 'wav'; src: string } | { id: number; do: 'drop'; src: string };
const voices = new Map<string, { sr: number; data: Float32Array }>();
export function wav16(v: { sr: number; data: Float32Array }): ArrayBuffer {
  const k = v.sr / 16000, n = Math.floor(v.data.length / k), buf = new ArrayBuffer(44 + n * 2), d = new DataView(buf);
  const s = (o: number, t: string) => { for (let i = 0; i < t.length; i++) d.setUint8(o + i, t.charCodeAt(i)); };
  s(0, 'RIFF'); d.setUint32(4, 36 + n * 2, true); s(8, 'WAVEfmt '); d.setUint32(16, 16, true); d.setUint16(20, 1, true); d.setUint16(22, 1, true);
  d.setUint32(24, 16000, true); d.setUint32(28, 32000, true); d.setUint16(32, 2, true); d.setUint16(34, 16, true); s(36, 'data'); d.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) { let m = 0, c = 0; for (let j = Math.floor(i * k); j < Math.floor((i + 1) * k); j++) { m += v.data[j]; c++; } d.setInt16(44 + i * 2, Math.max(-1, Math.min(1, m / (c || 1))) * 32767, true); }
  return buf;
}
export function work(m: MixMsg): { l: Float32Array; r: Float32Array } | ArrayBuffer | null {
  if (m.do === 'voice') { voices.set(m.src, { sr: m.sr, data: m.data }); return null; }
  if (m.do === 'drop') { voices.delete(m.src); return null; }
  if (m.do === 'mix') return mixdown(m.doc, voices, 48000);
  const v = voices.get(m.src); return v ? wav16(v) : null;
}
