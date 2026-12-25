import { AudioBufferSource, BufferTarget, CanvasSink, CanvasSource, Mp4OutputFormat, Output, QUALITY_HIGH, WebMOutputFormat, canEncodeAudio, canEncodeVideo, type Input } from 'mediabunny';
import type { Doc } from '@/engine/types';
import { SIZES } from '@/engine/types';
import { duration } from '@/engine/timeline';
import { FONT_LIST } from '@/engine/draw';
import { needed, renderFrame, usesMask, type MediaFrames } from '@/engine/render';
import { Masker } from './mask';
import { openInput } from './media';

export type Exported = { blob: Blob; ext: 'mp4' | 'webm'; seconds: number };
export const fileName = (title: string, ext: string) => `${title.normalize('NFKC').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '').toLowerCase().slice(0, 60) || 'suku-video'}.${ext}`;
export async function loadFonts(doc: Doc) {
  const sample = ('Aa0 ' + doc.words.map((w) => w.text).join('') + doc.fx.map((f) => Object.values(f.p).join('')).join('')).slice(0, 3000);
  await Promise.allSettled(FONT_LIST.flatMap((f) => [`400 40px "${f}"`, `800 40px "${f}"`, ...(f === 'DM Serif Display' ? [`italic 400 40px "${f}"`] : [])]).map((f) => document.fonts.load(f, sample)));
}

export async function exportVideo(o: { doc: Doc; blob: (src: string) => Promise<Blob>; mix: () => Promise<{ l: Float32Array; r: Float32Array }>; watermark: boolean; onProgress?: (k: number, note: string) => void; signal?: AbortSignal; fps?: number }): Promise<Exported> {
  const { doc, signal } = o, fps = o.fps ?? 30, D = duration(doc), [W, H] = SIZES[doc.aspect], N = Math.max(1, Math.round(D * fps)), stop = () => { if (signal?.aborted) throw new DOMException('Cancelled', 'AbortError'); };
  if (!D) throw new Error('There is nothing on the timeline yet.');
  o.onProgress?.(0, 'Getting ready'); await loadFonts(doc);
  const mp4 = await canEncodeVideo('avc', { width: W, height: H, quality: QUALITY_HIGH });
  if (!mp4 && !(await canEncodeVideo('vp9', { width: W, height: H, quality: QUALITY_HIGH }))) throw new Error('This browser cannot make video files. Use a current Chrome, Edge or Safari.');
  if (mp4 && !(await canEncodeAudio('aac', { numberOfChannels: 2, sampleRate: 48000 }))) (await import('@mediabunny/aac-encoder')).registerAacEncoder();
  stop(); o.onProgress?.(0.01, 'Mixing sound'); const mix = await o.mix(); stop();

  const inputs: Input[] = [], pics = new Map<string, { img: CanvasImageSource; w: number; h: number }>(), cur = new Map<string, { img: CanvasImageSource; w: number; h: number }>(), feeds = new Map<string, AsyncGenerator<{ canvas: HTMLCanvasElement | OffscreenCanvas } | null, void, unknown>>();
  const plan: string[][] = [], times = new Map<string, number[]>();
  for (let i = 0; i < N; i++) { const s = new Set<string>(); for (const n of needed(doc, Math.min(D - 1e-3, (i + 0.5) / fps))) { if (s.has(n.src)) continue; s.add(n.src); (times.get(n.src) ?? times.set(n.src, []).get(n.src)!).push(Math.max(0, n.t)); } plan.push([...s]); }
  const canvas = document.createElement('canvas'); canvas.width = W; canvas.height = H; const c = canvas.getContext('2d', { alpha: false })!;
  const masker = usesMask(doc) ? new Masker() : null; let maskImg: HTMLCanvasElement | null = null, maskSrc = '';
  const media: MediaFrames = { frame: (s) => pics.get(s) ?? cur.get(s) ?? null, mask: (s) => (s === maskSrc ? maskImg : null) };
  const target = new BufferTarget(), out = new Output({ format: mp4 ? new Mp4OutputFormat({ fastStart: 'in-memory' }) : new WebMOutputFormat(), target });
  try {
    for (const [src, ts] of times) {
      const s = doc.sources.find((x) => x.id === src), b = await o.blob(src); stop();
      if (s?.kind === 'image' || b.type.startsWith('image/')) { const im = await createImageBitmap(b); pics.set(src, { img: im, w: im.width, h: im.height }); continue; }
      const input = openInput(b); inputs.push(input); const v = await input.getPrimaryVideoTrack(); if (!v) throw new Error(`${s?.name ?? 'A take'} has no picture.`);
      const vw = await v.getDisplayWidth(), vh = await v.getDisplayHeight(), k = Math.min(1, 2560 / Math.max(vw, vh)), first = await v.getFirstTimestamp();
      feeds.set(src, new CanvasSink(v, { width: Math.round(vw * k), height: Math.round(vh * k), fit: 'fill', poolSize: 2 }).canvasesAtTimestamps(ts.map((t) => Math.max(first, t))));
    }
    const vs = new CanvasSource(canvas, { codec: mp4 ? 'avc' : 'vp9', quality: QUALITY_HIGH, keyFrameInterval: 2, latencyMode: 'quality' });
    const as = new AudioBufferSource({ codec: mp4 ? 'aac' : 'opus', bitrate: 192000 });
    out.addVideoTrack(vs, { frameRate: fps }); out.addAudioTrack(as); out.setMetadataTags({ title: doc.title }); await out.start();
    const samples = Math.round((N / fps) * 48000);
    for (let i = 0; i < N; i++) {
      stop();
      if (i % fps === 0) {
        const a = Math.round((i / fps) * 48000), n = Math.min(48000, samples - a);
        if (n > 0) { const ab = new AudioBuffer({ length: n, numberOfChannels: 2, sampleRate: 48000 }); ab.copyToChannel(mix.l.slice(a, a + n), 0); ab.copyToChannel(mix.r.slice(a, a + n), 1); await as.add(ab); }
      }
      for (const src of plan[i]) { const g = feeds.get(src); if (!g) continue; const r = await g.next(); if (!r.done && r.value) cur.set(src, { img: r.value.canvas, w: r.value.canvas.width, h: r.value.canvas.height }); }
      if (masker && plan[i][0]) { const f = cur.get(plan[i][0]); if (f) { maskImg = await masker.run(plan[i][0], f.img, f.w, f.h); maskSrc = plan[i][0]; } }
      c.save(); renderFrame(c, W, H, doc, Math.min(D - 1e-3, (i + 0.5) / fps), media, { watermark: o.watermark }); c.restore();
      await vs.add(i / fps, 1 / fps);
      if (i % 5 === 0) { o.onProgress?.(0.02 + 0.96 * (i / N), `Drawing frame ${i + 1} of ${N}`); await new Promise((r) => setTimeout(r, 0)); }
    }
    o.onProgress?.(0.99, 'Finishing the file'); await out.finalize();
    if (!target.buffer) throw new Error('The file came out empty. Try again.');
    o.onProgress?.(1, 'Done');
    return { blob: new Blob([target.buffer], { type: mp4 ? 'video/mp4' : 'video/webm' }), ext: mp4 ? 'mp4' : 'webm', seconds: N / fps };
  } catch (e) { if (out.state === 'started' || out.state === 'pending') await out.cancel().catch(() => {}); throw e; }
  finally { for (const g of feeds.values()) void g.return().catch(() => {}); inputs.forEach((i) => i.dispose()); masker?.close(); }
}
export function download(b: Blob, name: string) { const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); }
