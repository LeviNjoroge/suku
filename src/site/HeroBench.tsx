'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { defaults, fxById } from '../engine/effects';
import { FONT_LIST } from '../engine/draw';
import { renderFrame, type MediaFrames } from '../engine/render';
import type { Fx } from '../engine/types';
import { CUT, DUR, cutDoc, saidAt, secs, wave } from './sample';

/** The finished sample, drawn by the editor's own renderer. Three moments get an effect. */
const DOC = (() => {
  const d = cutDoc(), fx: Fx[] = ([['back-word', saidAt('people'), 2.4, { text: 'PEOPLE' }], ['back-count', saidAt('2011'), 2.4, { value: '2011' }], ['back-word', saidAt('cinema'), 2.2, { text: 'CINEMA' }]] as const)
    .flatMap(([kind, t, dur, p], i) => { const def = fxById(kind); return def ? [{ id: `h${i}`, kind, src: 'take', t, dur, p: { ...defaults(def), ...p } }] : []; });
  return { ...d, fx, style: { ...d.style, caption: { ...d.style.caption, y: 0.76, size: 1.12 } } };
})();
const STILL = 3.6;
const HOLD = 1500, SLIDE = 1500; // ms: raw take is shown, then the cut closes up
type Piece = { a: number; b: number; keep: boolean; shift: number };
const PIECES: Piece[] = (() => {
  const out: Piece[] = []; let at = 0, s = 0;
  for (const c of CUT.clips) { if (c.a > at) out.push({ a: at, b: c.a, keep: false, shift: at - s }); out.push({ a: c.a, b: c.b, keep: true, shift: c.a - s }); s += c.b - c.a; at = c.b; }
  if (at < DUR) out.push({ a: at, b: DUR, keep: false, shift: at - s });
  return out;
})();
const pct = (t: number) => `${(t / DUR) * 100}%`;

export function HeroBench() {
  const [run, setRun] = useState(0), [go, setGo] = useState(false), [playing, setPlaying] = useState(true);
  const canvas = useRef<HTMLCanvasElement>(null), video = useRef<HTMLVideoElement>(null), matte = useRef<HTMLVideoElement>(null), mask = useRef<HTMLCanvasElement | null>(null), count = useRef<HTMLSpanElement>(null), head = useRef<HTMLSpanElement>(null);
  const clock = useRef(0), still = useRef(false);

  const paint = useCallback(() => {
    const cv = canvas.current, c = cv?.getContext('2d'); if (!cv || !c) return;
    const v = video.current, m = matte.current; let cut: HTMLCanvasElement | null = null;
    if (!v || v.readyState < 2) return;
    if (m && m.readyState >= 2) { // the matte is grey where the person is; turn that into transparency
      if (Math.abs(m.currentTime - v.currentTime) > 0.07 && !m.seeking) m.currentTime = v.currentTime;
      cut = mask.current ??= Object.assign(document.createElement('canvas'), { width: 135, height: 240 });
      const x = cut.getContext('2d', { willReadFrequently: true })!; x.drawImage(m, 0, 0, 135, 240); const d = x.getImageData(0, 0, 135, 240);
      for (let i = 0; i < d.data.length; i += 4) { d.data[i + 3] = d.data[i]; d.data[i] = d.data[i + 1] = d.data[i + 2] = 255; } x.putImageData(d, 0, 0);
    }
    const media: MediaFrames = { frame: () => ({ img: v, w: 540, h: 960 }), mask: () => cut };
    c.save(); renderFrame(c, cv.width, cv.height, DOC, clock.current, media); c.restore();
    if (head.current) head.current.style.left = pct(clock.current);
  }, []);

  useEffect(() => { // the length counter falls while the blocks close up
    const el = count.current; if (!el) return; setGo(true);
    still.current = matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (still.current) { el.textContent = CUT.dur.toFixed(1); clock.current = STILL; setPlaying(false); return; }
    clock.current = 0; let raf = 0; const t0 = performance.now(); el.textContent = DUR.toFixed(1);
    const step = (now: number) => {
      const k = Math.min(1, Math.max(0, (now - t0 - HOLD) / SLIDE)), e = k < 0.5 ? 4 * k ** 3 : 1 - (-2 * k + 2) ** 3 / 2;
      el.textContent = (DUR + (CUT.dur - DUR) * e).toFixed(1); if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step); return () => cancelAnimationFrame(raf);
  }, [run]);

  useEffect(() => { void Promise.allSettled(FONT_LIST.map((f) => document.fonts.load(`700 24px "${f}"`))).then(paint); }, [paint]);
  useEffect(() => {
    const v = video.current;
    const m = matte.current;
    if (!playing) { v?.pause(); m?.pause(); paint(); return; }
    v?.play().catch(() => {}); m?.play().catch(() => {});
    let raf = 0, last = performance.now(), shown = 0, seen = true;
    const io = new IntersectionObserver(([e]) => { seen = e.isIntersecting; for (const x of [v, m]) if (seen) x?.play().catch(() => {}); else x?.pause(); });
    if (canvas.current) io.observe(canvas.current);
    const step = (now: number) => { if (seen) { clock.current = (clock.current + Math.min(0.1, (now - last) / 1000)) % CUT.dur; if (now - shown > 30) { shown = now; paint(); } } last = now; raf = requestAnimationFrame(step); };
    raf = requestAnimationFrame(step); return () => { cancelAnimationFrame(raf); io.disconnect(); };
  }, [playing, paint]);

  return (
    <div className="s-deck">
      <figure className="s-stage">
        <video ref={video} src="/media/loop-a.mp4#t=0.6" muted loop playsInline preload="auto" aria-hidden="true" tabIndex={-1} onLoadedData={paint} onSeeked={paint} />
        <video ref={matte} className="s-matte" src="/media/loop-a-matte.mp4#t=0.6" muted loop playsInline preload="auto" aria-hidden="true" tabIndex={-1} onLoadedData={paint} onSeeked={paint} />
        <canvas ref={canvas} width={540} height={960} role="img" aria-label="The finished sample playing, with captions that follow the speech and a large word behind the speaker" />
        <button type="button" className="s-round" onClick={() => setPlaying(!playing)}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d={playing ? 'M7 5h3.5v14H7zM13.5 5H17v14h-3.5z' : 'M8 5l11 7-11 7z'} /></svg>
          <span className="sr">{playing ? 'Pause the video' : 'Play the video'}</span>
        </button>
      </figure>
      <div className="s-bench">
        <div className="s-bench-read">
          <p className="s-count"><span ref={count} aria-hidden="true">{DUR.toFixed(1)}</span><small aria-hidden="true">s</small><span className="sr">The sample take goes from {secs(DUR)} to {secs(CUT.dur)}.</span></p>
          <p className="s-bench-note">The sample take is {secs(DUR)} long. Cut the silence and {secs(CUT.dur)} is left.</p>
          <button type="button" className="s-replay" onClick={() => { setRun(run + 1); if (!still.current) setPlaying(true); }}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 12a8 8 0 1 0 2.6-5.9M4 4v4.5h4.5" /></svg>Replay the cut
          </button>
        </div>
        <div className={go ? 's-strip is-go' : 's-strip'} key={run} aria-hidden="true" style={{ '--hold': `${HOLD}ms`, '--slide': `${SLIDE}ms` } as React.CSSProperties}>
          <div className="s-ruler">{Array.from({ length: 6 }, (_, i) => <span key={i} style={{ left: pct(i * 5) }}>{i * 5}s</span>)}</div>
          <div className="s-track">
            {PIECES.map((p, i) => (
              <span key={i} className={p.keep ? 's-blk' : 's-gap'} style={{ left: pct(p.a), width: pct(p.b - p.a), '--shift': `${(-p.shift / DUR) * 100}cqw`, '--i': i } as React.CSSProperties}>
                <svg viewBox="0 0 1000 100" preserveAspectRatio="none"><path d={wave(p.a, p.b)} vectorEffect="non-scaling-stroke" /></svg>
              </span>
            ))}
            <span ref={head} className="s-playhead" />
            <span className="s-freed" style={{ left: pct(CUT.dur) }}>−{secs(DUR - CUT.dur)}</span>
          </div>
        </div>
      </div>
    </div>
  );
}
