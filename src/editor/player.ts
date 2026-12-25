import type { Doc } from '@/engine/types';
import { SIZES } from '@/engine/types';
import { anchor, clipAt, duration, toTimeline } from '@/engine/timeline';
import { needed, renderFrame, usesMask, type MediaFrames } from '@/engine/render';
import { loadFonts } from './fonts';
import { Mixer } from './mixer';
import { Masker } from './mask';

type Pair = { els: HTMLVideoElement[]; w: number; h: number };
const clean = { l: new Float32Array(0), r: new Float32Array(0) };

/** The mixed sound is the clock. Two hidden players per take let the next cut start on time. */
export class Player implements MediaFrames {
  mixer = new Mixer(); masker = new Masker();
  T = 0; playing = false; watermark = false; onTime: (T: number) => void = () => {}; onState: (playing: boolean) => void = () => {};
  private pairs = new Map<string, Pair>(); private pics = new Map<string, HTMLImageElement>(); private urls = new Map<string, string>();
  private ac: AudioContext | null = null; private buf: AudioBuffer | null = null; private node: AudioBufferSourceNode | null = null;
  private t0 = 0; private off = 0; private raf = 0; private dirty = true; private live = new Map<string, HTMLVideoElement>(); private mixT: ReturnType<typeof setTimeout> | null = null; private mixN = 0; private stale = 0; private want = new Map<HTMLVideoElement, number>();
  constructor(public doc: Doc, private cv: HTMLCanvasElement) { this.size(); const loop = () => { this.raf = requestAnimationFrame(loop); this.frameTick(); }; loop(); this.fonts(); }
  private fontT: ReturnType<typeof setTimeout> | null = null;
  private fonts() { this.fontT = null; void loadFonts(this.doc).then(() => this.touch()); }

  touch() { this.dirty = true; }
  addMedia(id: string, kind: 'video' | 'image', blob: Blob, w: number, h: number) {
    if (this.urls.has(id)) return; const url = URL.createObjectURL(blob); this.urls.set(id, url);
    if (kind === 'image') { const im = new Image(); im.onload = () => this.touch(); im.src = url; this.pics.set(id, im); return; }
    const els = [0, 1].map(() => {
      const v = document.createElement('video'); v.muted = true; v.playsInline = true; v.preload = 'auto'; v.src = url; v.disablePictureInPicture = true;
      v.addEventListener('seeked', () => { const x = this.want.get(v); this.want.delete(v); if (x !== undefined && Math.abs(v.currentTime - x) > 0.02) this.seekEl(v, x); this.touch(); });
      v.addEventListener('loadeddata', () => this.touch()); return v;
    });
    this.pairs.set(id, { els, w, h });
  }
  drop(id: string) { const u = this.urls.get(id); if (u) URL.revokeObjectURL(u); this.urls.delete(id); this.pics.delete(id); this.pairs.get(id)?.els.forEach((v) => { v.pause(); v.removeAttribute('src'); }); this.pairs.delete(id); void this.mixer.drop(id); }
  setDoc(d: Doc) {
    if (d === this.doc) return;
    const old = this.doc, sound = old.clips !== d.clips || old.sfx !== d.sfx || old.fx !== d.fx || old.style !== d.style || old.sources.length !== d.sources.length;
    this.doc = d; this.size();
    if (old.clips !== d.clips && old.clips.length && d.clips.length) { const a = anchor(old, this.T), n = toTimeline(d, a.src, a.t); this.move(Math.min(n?.T ?? this.T, duration(d))); }
    if (sound) this.remix(); if ((old.words !== d.words || old.fx !== d.fx) && !this.fontT) this.fontT = setTimeout(() => this.fonts(), 300); this.touch();
  }
  private size() { const [W, H] = SIZES[this.doc.aspect], k = Math.min(1, 720 / W); const w = Math.round(W * k), h = Math.round(H * k); if (this.cv.width !== w || this.cv.height !== h) { this.cv.width = w; this.cv.height = h; } }
  remix(now = false) { if (this.mixT) clearTimeout(this.mixT); this.mixT = setTimeout(() => void this.build(), now ? 0 : 260); }
  private async build() {
    const n = ++this.mixN; if (!this.doc.clips.length) { this.buf = null; return; }
    const m = await this.mixer.mix(this.doc).catch(() => clean); if (n !== this.mixN || !m.l.length) return;
    this.ac ??= new AudioContext({ sampleRate: 48000 });
    const b = this.ac.createBuffer(2, m.l.length, 48000); b.copyToChannel(m.l as Float32Array<ArrayBuffer>, 0); b.copyToChannel(m.r as Float32Array<ArrayBuffer>, 1); this.buf = b;
    if (this.playing) this.begin(this.T);
  }
  private begin(T: number) {
    this.node?.disconnect(); this.node = null; const ac = this.ac!; this.t0 = ac.currentTime; this.off = T;
    if (this.buf && T < this.buf.duration) { const s = ac.createBufferSource(); s.buffer = this.buf; s.connect(ac.destination); s.start(0, T); this.node = s; }
  }
  async play() {
    if (this.playing || !this.doc.clips.length) return; this.ac ??= new AudioContext({ sampleRate: 48000 }); await this.ac.resume();
    if (this.T >= duration(this.doc) - 0.05) this.move(0);
    if (!this.buf) await this.build();
    this.playing = true; this.begin(this.T); this.onState(true);
  }
  pause() { if (!this.playing) return; this.playing = false; this.node?.stop(); this.node = null; this.pairs.forEach((p) => p.els.forEach((v) => v.pause())); this.onState(false); this.touch(); }
  toggle() { if (this.playing) this.pause(); else void this.play(); }
  seek(T: number) { this.move(Math.max(0, Math.min(duration(this.doc), T))); if (this.playing) this.begin(this.T); }
  private move(T: number) { this.T = T; this.onTime(T); this.touch(); if (this.playing) this.begin(T); }
  private seekEl(v: HTMLVideoElement, t: number) { if (v.readyState < 1) { this.want.set(v, t); v.addEventListener('loadedmetadata', () => { const x = this.want.get(v); this.want.delete(v); if (x !== undefined) v.currentTime = x; }, { once: true }); return; } if (v.seeking) { this.want.set(v, t); return; } if (Math.abs(v.currentTime - t) > 0.012) v.currentTime = t; }

  frame(src: string) {
    const p = this.pics.get(src); if (p) return p.complete && p.naturalWidth ? { img: p, w: p.naturalWidth, h: p.naturalHeight } : null;
    const v = this.live.get(src); return v && v.readyState >= 2 ? { img: v, w: v.videoWidth, h: v.videoHeight } : null;
  }
  mask(src: string) { return this.masker.get(src); }

  private frameTick() {
    if (this.playing) {
      this.T = this.off + (this.ac!.currentTime - this.t0); const D = duration(this.doc);
      if (this.T >= D) { this.T = D; this.pause(); }
      this.onTime(this.T); this.dirty = true;
    }
    if (!this.dirty) return;
    const d = this.doc, T = Math.min(this.T, Math.max(0, duration(d) - 0.001)); this.dirty = false;
    const c = this.cv.getContext('2d')!;
    if (!d.clips.length) { c.fillStyle = '#0b1526'; c.fillRect(0, 0, this.cv.width, this.cv.height); return; }
    const need = needed(d, T), at = clipAt(d, T)!, seen = new Set<string>(); let ready = true;
    for (const [i, n] of need.entries()) {
      const p = this.pairs.get(n.src); if (!p || seen.has(n.src)) continue; seen.add(n.src);
      let k = 0, next: number | null = null;
      if (i === 0 || n.src === at.clip.src) {
        for (let j = 0; j < at.i; j++) if (d.clips[j].src === at.clip.src) k++;
        const nx = d.clips.slice(at.i + 1).find((x) => x.src === n.src); next = nx ? nx.a : null; k %= 2;
      }
      const v = p.els[k], o = p.els[1 - k]; this.live.set(n.src, v);
      if (this.playing) {
        const drift = v.currentTime - n.t;
        if (Math.abs(drift) > 0.18) { if (!v.seeking) v.currentTime = n.t; } else v.playbackRate = Math.abs(drift) > 0.03 ? (drift > 0 ? 0.94 : 1.06) : 1;
        if (v.paused) v.play().catch(() => {});
        if (!o.paused) o.pause(); if (next !== null) this.seekEl(o, next);
      } else { if (!v.paused) v.pause(); if (!o.paused) o.pause(); this.seekEl(v, n.t); }
      if (v.readyState < 2) ready = false;
    }
    this.pairs.forEach((p, id) => { if (!seen.has(id)) p.els.forEach((v) => { if (!v.paused) v.pause(); }); });
    // Hold the last picture for a moment instead of flashing black while a take is being found.
    if (!ready && this.stale++ < 24) { this.dirty = true; return; } this.stale = 0;
    if (usesMask(d) && need[0]) { const f = this.frame(need[0].src); if (f) this.masker.hint(need[0].src, f.img, f.w, f.h, () => { if (!this.playing) { if (this.settle !== T) { this.settle = T; this.touch(); } } }); }
    c.save(); try { renderFrame(c, this.cv.width, this.cv.height, d, T, this, { watermark: this.watermark }); } catch (e) { console.error(e); } c.restore();
  }
  private settle = -1;
  close() { cancelAnimationFrame(this.raf); this.pause(); if (this.mixT) clearTimeout(this.mixT); if (this.fontT) clearTimeout(this.fontT); this.urls.forEach((u) => URL.revokeObjectURL(u)); this.pairs.forEach((p) => p.els.forEach((v) => v.removeAttribute('src'))); void this.ac?.close(); this.mixer.close(); this.masker.close(); }
}
