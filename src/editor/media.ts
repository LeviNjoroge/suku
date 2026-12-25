import { ALL_FORMATS, AudioBufferSink, BlobSource, CanvasSink, Input } from 'mediabunny';

export type Voice = { sr: number; data: Float32Array };
export type Probe = { kind: 'video' | 'image'; dur: number; w: number; h: number; voice: Voice | null; peaks: number[] };
export const SR = 48000;
export const PEAKS = 60;
export const openInput = (b: Blob) => new Input({ source: new BlobSource(b), formats: ALL_FORMATS });
const isImage = (b: Blob) => b.type.startsWith('image/');

export function peaksOf(v: Voice, dur: number): number[] {
  const n = Math.max(1, Math.round(dur * PEAKS)), step = v.sr / PEAKS, out = new Array<number>(n);
  for (let i = 0; i < n; i++) {
    let m = 0; const e = Math.min(v.data.length, Math.floor((i + 1) * step));
    for (let j = Math.floor(i * step); j < e; j += 2) { const x = Math.abs(v.data[j]); if (x > m) m = x; }
    out[i] = Math.round(m * 1000) / 1000;
  }
  return out;
}

function pour(buf: AudioBuffer, at: number, out: Float32Array) {
  const chans = Array.from({ length: buf.numberOfChannels }, (_, i) => buf.getChannelData(i));
  const start = Math.round(at * SR), k = buf.sampleRate / SR, n = Math.ceil(buf.length / k);
  for (let i = 0; i < n; i++) {
    const o = start + i; if (o < 0) continue; if (o >= out.length) break;
    const x = i * k, a = Math.min(buf.length - 1, Math.floor(x)), b = Math.min(buf.length - 1, a + 1), f = x - a;
    let s = 0; for (const c of chans) s += c[a] * (1 - f) + c[b] * f;
    out[o] = s / chans.length;
  }
}

async function decodeVoice(input: Input, blob: Blob, dur: number, tick?: (k: number) => void): Promise<Voice | null> {
  const track = await input.getPrimaryAudioTrack().catch(() => null);
  if (!track) return null;
  if (await track.canDecode().catch(() => false)) {
    try {
      const data = new Float32Array(Math.ceil(dur * SR));
      for await (const w of new AudioBufferSink(track).buffers()) { pour(w.buffer, w.timestamp, data); tick?.(Math.min(1, w.timestamp / dur)); }
      return { sr: SR, data };
    } catch { /* the browser's own decoder is tried next */ }
  }
  try {
    const buf = await new OfflineAudioContext(1, 1, SR).decodeAudioData(await blob.arrayBuffer());
    const data = new Float32Array(Math.ceil(dur * SR)); pour(buf, 0, data);
    return { sr: SR, data };
  } catch { return null; }
}

export async function probe(blob: Blob, tick?: (k: number) => void): Promise<Probe> {
  if (isImage(blob)) {
    const b = await createImageBitmap(blob); const r = { kind: 'image' as const, dur: 0, w: b.width, h: b.height, voice: null, peaks: [] }; b.close(); return r;
  }
  const input = openInput(blob);
  try {
    const v = await input.getPrimaryVideoTrack();
    if (!v) throw new Error('That file has no picture in it. Choose a video or an image.');
    if (!(await v.canDecode())) throw new Error('This browser cannot read that video format. Export it as H.264 MP4 and try again.');
    const dur = await input.computeDuration();
    const voice = await decodeVoice(input, blob, dur, tick);
    return { kind: 'video', dur, w: await v.getDisplayWidth(), h: await v.getDisplayHeight(), voice, peaks: voice ? peaksOf(voice, dur) : [] };
  } finally { input.dispose(); }
}

/** Voice only, for a project that is being reopened. */
export async function readVoice(blob: Blob, dur: number) { if (isImage(blob)) return null; const i = openInput(blob); try { return await decodeVoice(i, blob, dur); } finally { i.dispose(); } }

/** Small stills across the take: one image strip per source, drawn once. */
export type Strip = { url: string; n: number; w: number; h: number; dur: number };
export async function strip(blob: Blob, dur: number, ratio: number): Promise<Strip> {
  const h = 56, w = Math.max(20, Math.round(h * ratio));
  const n = isImage(blob) ? 1 : Math.min(60, Math.max(4, Math.ceil(dur / 1.5)));
  const c = document.createElement('canvas'); c.width = w * n; c.height = h; const x = c.getContext('2d')!;
  if (isImage(blob)) { const b = await createImageBitmap(blob); x.drawImage(b, 0, 0, w, h); b.close(); }
  else {
    const input = openInput(blob);
    try {
      const v = await input.getPrimaryVideoTrack(); if (!v) throw new Error('no video');
      const ts = Array.from({ length: n }, (_, i) => ((i + 0.5) / n) * dur); let i = 0;
      for await (const f of new CanvasSink(v, { width: w, height: h, fit: 'cover', poolSize: 1 }).canvasesAtTimestamps(ts)) { if (f) x.drawImage(f.canvas, i * w, 0); i++; }
    } finally { input.dispose(); }
  }
  return { url: c.toDataURL('image/jpeg', 0.7), n, w, h, dur };
}

/** Reference study: eight stills and how often the picture changes. Nothing else leaves this function. */
export async function study(blob: Blob, tick?: (k: number) => void): Promise<{ frames: string[]; cutsPerMin: number; dur: number; light: number }> {
  const input = openInput(blob);
  try {
    const v = await input.getPrimaryVideoTrack(); if (!v) throw new Error('That file has no picture in it.');
    const dur = await input.computeDuration(), span = Math.min(dur, 90), W = 32, H = 32;
    const ts = Array.from({ length: Math.floor(span * 5) }, (_, i) => i / 5);
    let prev: Uint8ClampedArray | null = null, cuts = 0, light = 0, n = 0, last = -9;
    const small = document.createElement('canvas'); small.width = W; small.height = H; const x = small.getContext('2d', { willReadFrequently: true })!;
    for await (const f of new CanvasSink(v, { width: 64, height: 64, fit: 'fill', poolSize: 1 }).canvasesAtTimestamps(ts)) {
      if (f) {
        x.drawImage(f.canvas, 0, 0, W, H); const d = x.getImageData(0, 0, W, H).data; let diff = 0, sum = 0;
        for (let i = 0; i < d.length; i += 4) { sum += d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11; if (prev) diff += Math.abs(d[i] - prev[i]) + Math.abs(d[i + 1] - prev[i + 1]) + Math.abs(d[i + 2] - prev[i + 2]); }
        light += sum / (W * H * 255);
        if (prev && diff / (W * H * 3) > 26 && n - last > 1) { cuts++; last = n; }
        prev = d;
      }
      n++; tick?.(0.7 * (n / ts.length));
    }
    const vw = await v.getDisplayWidth(), vh = await v.getDisplayHeight(), k = Math.min(1, 480 / Math.max(vw, vh)); const frames: string[] = [];
    const big = document.createElement('canvas'); big.width = Math.round(vw * k); big.height = Math.round(vh * k); const bx = big.getContext('2d')!;
    for await (const f of new CanvasSink(v, { width: big.width, height: big.height, fit: 'fill', poolSize: 1 }).canvasesAtTimestamps(Array.from({ length: 8 }, (_, i) => ((i + 0.5) / 8) * span))) { if (f) { bx.drawImage(f.canvas, 0, 0); frames.push(big.toDataURL('image/jpeg', 0.72)); } tick?.(0.7 + frames.length * 0.035); }
    return { frames, cutsPerMin: Math.round((cuts / span) * 600) / 10, dur, light: light / Math.max(1, n) };
  } finally { input.dispose(); }
}
