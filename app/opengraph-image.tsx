import { ImageResponse } from 'next/og';
import { CUT, DUR, PEAKS, secs } from '@/site/sample';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';
export const alt = 'Suku, a video editor for people who talk to camera';
export default function OG() {
  const W = 1056, scale = W / DUR; let at = 0;
  return new ImageResponse(
    <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', background: '#f4f6fa', color: '#0b1526', fontFamily: 'sans-serif' }}>
      <div style={{ display: 'flex', flexDirection: 'column', padding: '64px 72px 0' }}>
        <div style={{ display: 'flex', alignItems: 'center', fontSize: 44, fontWeight: 700 }}>
          <svg width="56" height="56" viewBox="0 0 32 32"><path d="M4 3h13a3 3 0 0 1 3 3v9H7a3 3 0 0 1-3-3V3Z" fill="#1f4bff" /><path d="M12 17h13a3 3 0 0 1 3 3v9H15a3 3 0 0 1-3-3v-9Z" fill="#ffb000" /></svg>
          <div style={{ display: 'flex', marginLeft: 16 }}>suku</div>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', marginTop: 40, fontSize: 82, lineHeight: 1.04, letterSpacing: -3, fontWeight: 700 }}><div style={{ display: 'flex' }}>The video editor for</div><div style={{ display: 'flex', marginLeft: 72 }}>people who talk to camera</div></div>
      </div>
      <div style={{ display: 'flex', position: 'absolute', left: 0, bottom: 0, width: 1200, height: 216, background: '#0b1526' }}>
        {CUT.clips.map((c) => { const x = at; at += c.b - c.a; const bars = PEAKS.slice(Math.floor(c.a * 10), Math.ceil(c.b * 10)); return (
          <div key={c.id} style={{ position: 'absolute', display: 'flex', alignItems: 'center', justifyContent: 'space-around', left: 72 + x * scale, top: 54, width: (c.b - c.a) * scale - 5, height: 108, background: '#1f4bff', borderRadius: 8 }}>
            {bars.map((b, i) => <div key={i} style={{ display: 'flex', width: 3, height: Math.max(4, b * 0.95), background: '#ffffff' }} />)}
          </div>); })}
        <div style={{ position: 'absolute', display: 'flex', left: 72 + at * scale + 28, top: 82, fontSize: 40, color: '#ffb000' }}>{secs(DUR)} to {secs(CUT.dur)}</div>
      </div>
    </div>, size);
}
