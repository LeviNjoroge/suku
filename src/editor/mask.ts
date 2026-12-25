type Seg = { setOptions(o: object): void; onResults(f: (r: { segmentationMask: CanvasImageSource }) => void): void; send(i: { image: HTMLCanvasElement }): Promise<void>; initialize?(): Promise<void>; close(): Promise<void> };
declare global { interface Window { SelfieSegmentation?: new (o: { locateFile(f: string): string }) => Seg } }
let script: Promise<void> | null = null;
const load = () => (script ??= new Promise<void>((ok, no) => { const s = document.createElement('script'); s.src = '/vendor/seg/selfie_segmentation.js'; s.onload = () => ok(); s.onerror = () => { script = null; no(new Error('mask')); }; document.head.append(s); }));

/** Finds the person so words and shapes can sit behind them. Runs on this device. */
export class Masker {
  private seg: Seg | null = null; private ready: Promise<boolean> | null = null; private busy = false; failed = false;
  private small = document.createElement('canvas'); private out = document.createElement('canvas');
  last: { src: string; img: HTMLCanvasElement } | null = null;
  start(): Promise<boolean> {
    return (this.ready ??= (async () => {
      try {
        // the library opens an alert box when WebGL is missing, so check before loading it
        const gl = document.createElement('canvas').getContext('webgl2') ?? document.createElement('canvas').getContext('webgl'); if (!gl) throw new Error('mask');
        gl.getExtension('WEBGL_lose_context')?.loseContext();
        await load(); if (!window.SelfieSegmentation) throw new Error('mask');
        const s = new window.SelfieSegmentation({ locateFile: (f) => `/vendor/seg/${f}` });
        s.setOptions({ modelSelection: 0, selfieMode: false });
        s.onResults((r) => { const m = this.out, x = m.getContext('2d', { willReadFrequently: true })!; m.width = this.small.width; m.height = this.small.height; x.drawImage(r.segmentationMask, 0, 0, m.width, m.height);
          // firm up the edge, so half-certain background does not show as a smudge
          const d = x.getImageData(0, 0, m.width, m.height); for (let i = 3; i < d.data.length; i += 4) d.data[i] = Math.max(0, Math.min(255, (d.data[i] - 120) * 2.4)); x.putImageData(d, 0, 0); });
        await Promise.race([s.initialize?.(), new Promise((_, no) => setTimeout(() => no(new Error('slow')), 45000))]);
        this.seg = s; return true;
      } catch { this.failed = true; return false; }
    })());
  }
  /** Resolves with a mask of this exact frame. */
  async run(src: string, img: CanvasImageSource, w: number, h: number): Promise<HTMLCanvasElement | null> {
    if (!(await this.start()) || !this.seg) return null;
    const k = 256 / Math.max(w, h), s = this.small, W = Math.max(2, Math.round(w * k)), H = Math.max(2, Math.round(h * k));
    if (s.width !== W || s.height !== H) { s.width = W; s.height = H; }
    s.getContext('2d')!.drawImage(img, 0, 0, W, H);
    try { await this.seg.send({ image: s }); this.last = { src, img: this.out }; return this.out; } catch { this.failed = true; return null; }
  }
  /** Preview: never waits; keeps the previous mask while a new one is worked out. */
  hint(src: string, img: CanvasImageSource, w: number, h: number, done: () => void) {
    if (this.busy || this.failed) return; this.busy = true;
    this.run(src, img, w, h).then(done).finally(() => { this.busy = false; });
  }
  get(src: string) { return this.last?.src === src ? this.last.img : null; }
  close() { this.seg?.close().catch(() => {}); this.seg = null; }
}
