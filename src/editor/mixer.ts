import type { Doc } from '@/engine/types';
import { work, type MixMsg } from './mixcore';
type Req = MixMsg extends infer M ? (M extends { id: number } ? Omit<M, 'id'> : never) : never;
/** Voices live in a worker so rebuilding the sound never freezes the picture. */
export class Mixer {
  private w: Worker | null = null; private n = 0; private wait = new Map<number, [(v: unknown) => void, (e: Error) => void]>();
  constructor() {
    try {
      this.w = new Worker(new URL('./mix.worker.ts', import.meta.url), { type: 'module' });
      this.w.onmessage = (e) => { const p = this.wait.get(e.data.id); this.wait.delete(e.data.id); if (p) { if (e.data.error) p[1](new Error(e.data.error)); else p[0](e.data.out); } };
      this.w.onerror = () => { const all = [...this.wait.values()]; this.wait.clear(); all.forEach((p) => p[1](new Error('Sound could not be mixed.'))); };
    } catch { this.w = null; }
  }
  private ask(m: Req, t: Transferable[] = []): Promise<unknown> {
    const id = ++this.n, msg = { ...m, id } as MixMsg;
    if (!this.w) return Promise.resolve().then(() => work(msg));
    return new Promise((ok, no) => { this.wait.set(id, [ok, no]); this.w!.postMessage(msg, t); });
  }
  voice(src: string, v: { sr: number; data: Float32Array }) { return this.ask({ do: 'voice', src, sr: v.sr, data: v.data }, this.w ? [v.data.buffer as ArrayBuffer] : []); }
  drop(src: string) { return this.ask({ do: 'drop', src }); }
  mix(doc: Doc) { return this.ask({ do: 'mix', doc: { ...doc, sources: doc.sources.map((s) => ({ ...s, peaks: undefined })) } }) as Promise<{ l: Float32Array; r: Float32Array }>; }
  async wav(src: string) { const b = (await this.ask({ do: 'wav', src })) as ArrayBuffer | null; return b ? new Blob([b], { type: 'audio/wav' }) : null; }
  close() { this.w?.terminate(); this.w = null; }
}
