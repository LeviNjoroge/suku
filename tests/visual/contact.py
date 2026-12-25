"""Draws every effect at its half-way point into contact sheets, to check by eye.
Usage: python3 tests/visual/contact.py OUT_DIR   (needs Chrome, playwright and esbuild)"""
import base64, functools, http.server, os, shutil, subprocess, sys, tempfile, threading
from playwright.sync_api import sync_playwright

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
OUT = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else tempfile.mkdtemp())
ESBUILD = next((p for p in [f'{ROOT}/node_modules/.bin/esbuild', shutil.which('esbuild'), '/opt/npm-tools/node_modules/esbuild/bin/esbuild'] if p and os.path.exists(p)), 'esbuild')
FONTS = ['@fontsource-variable/bricolage-grotesque', '@fontsource-variable/instrument-sans', '@fontsource/anton', '@fontsource/archivo-black', '@fontsource/baloo-2/800.css', '@fontsource/bebas-neue', '@fontsource/caveat-brush', '@fontsource/dm-serif-display', '@fontsource/space-mono', '@fontsource/space-mono/700.css']
ENTRY = ''.join(f"import '{f}';\n" for f in FONTS) + f"import * as E from '{ROOT}/src/engine/index.ts';\n" + r"""
const v = document.createElement('video'); v.muted = true; v.src = '/public/media/loop-a.mp4';
const mv = document.createElement('video'); mv.muted = true; mv.src = '/public/media/loop-a-matte.mp4';
const go = (x, t) => new Promise((r) => { x.onseeked = () => r(0); x.currentTime = t; }), seek = (t) => Promise.all([go(v, t), go(mv, t)]);
window.sheet = async (aspect, from, n, cols, cw, only) => {
  if (!v.videoWidth) await new Promise((r) => { v.onloadeddata = r; v.load(); });
  if (!mv.videoWidth) await new Promise((r) => { mv.onloadeddata = r; mv.load(); });
  await Promise.all([...document.fonts].map((f) => f.load().catch(() => 0)));
  const [W, H] = E.SIZES[aspect], ch = Math.round(cw * H / W), all = only ? E.EFFECTS.filter((f) => only.includes(f.id)) : E.EFFECTS, fx = all.slice(from, from + n);
  const out = document.createElement('canvas'); out.width = cols * (cw + 6); out.height = Math.ceil(fx.length / cols) * (ch + 24); const o = out.getContext('2d'); o.fillStyle = '#fff'; o.fillRect(0, 0, out.width, out.height);
  const mask = document.createElement('canvas'); mask.width = 540; mask.height = 960; const m = mask.getContext('2d'); await seek(2); m.drawImage(mv, 0, 0, 540, 960);
  const px = m.getImageData(0, 0, 540, 960); for (let i = 0; i < px.data.length; i += 4) { px.data[i + 3] = px.data[i]; px.data[i] = px.data[i + 1] = px.data[i + 2] = 255; } m.putImageData(px, 0, 0);
  const big = document.createElement('canvas'); big.width = W; big.height = H; const c = big.getContext('2d');
  for (let i = 0; i < fx.length; i++) {
    const f = fx[i], d = E.emptyDoc('x'); d.aspect = aspect; d.sources = [{ id: 'a', name: 'a', kind: 'video', dur: 60, w: v.videoWidth, h: v.videoHeight }]; d.clips = [{ id: 'c', src: 'a', a: 0, b: 60 }];
    d.words = ['this', 'is', 'caption'].map((t, j) => ({ id: 'w' + j, src: 'a', a: 1 + f.dur * 0.5 - 0.3 + j * 0.2, b: 1 + f.dur * 0.5 - 0.1 + j * 0.2, text: t })); d.fx = [{ id: 'f', kind: f.id, src: 'a', t: 1, dur: f.dur, p: E.defaults(f) }];
    E.renderFrame(c, W, H, d, 1 + f.dur * 0.5, { frame: (s) => (s === 'a' ? { img: v, w: v.videoWidth, h: v.videoHeight } : null), mask: () => (window.NOMASK ? null : mask) }, { watermark: i % 4 === 0 });
    const x = (i % cols) * (cw + 6), y = Math.floor(i / cols) * (ch + 24); o.drawImage(big, x, y + 20, cw, ch); o.fillStyle = '#000'; o.font = '14px sans-serif'; o.fillText(f.id, x + 2, y + 15);
  }
  return out.toDataURL('image/jpeg', 0.85);
};
window.heads = async () => { const out = []; for (const n of ['a', 'b']) { const x = document.createElement('video'); x.muted = true; x.src = `/public/media/loop-${n}-matte.mp4`; await new Promise((r) => { x.onloadeddata = r; x.load(); }); const k = document.createElement('canvas'); k.width = 540; k.height = 960; const g = k.getContext('2d', { willReadFrequently: true }); for (const t of [0.5, 2, 4, 6]) { await go(x, t); g.drawImage(x, 0, 0, 540, 960); const p = g.getImageData(0, 0, 540, 960); for (let i = 0; i < p.data.length; i += 4) p.data[i + 3] = p.data[i]; g.putImageData(p, 0, 0); const h = E.readHead(k, 540, 960); out.push(`loop-${n} ${t}s ` + (h ? `x ${h.x.toFixed(2)} y ${h.y.toFixed(2)} w ${h.w.toFixed(2)} top ${h.top.toFixed(2)} chin ${(h.y + h.w * 0.78 * 540 / 960).toFixed(2)}` : 'none')); } } return out; };
window.COUNT = E.EFFECTS.length; window.OVER = E.EFFECTS.filter((f) => f.layer === 'over').map((f) => f.id);
"""

def main():
    tmp = tempfile.mkdtemp(); os.makedirs(OUT, exist_ok=True)
    entry = os.path.join(tmp, 'entry.js'); open(entry, 'w').write(ENTRY)
    subprocess.run([ESBUILD, entry, '--bundle', f'--outfile={tmp}/out.js', '--loader:.woff2=dataurl', '--loader:.woff=empty', '--log-level=warning'], check=True, env={**os.environ, 'NODE_PATH': f'{ROOT}/node_modules'})
    class H(http.server.SimpleHTTPRequestHandler):
        def translate_path(self, p):
            p = p.split('?')[0]; return os.path.join(tmp, p[5:]) if p.startswith('/tmp/') else super().translate_path(p)
        def log_message(self, *a): pass
    open(os.path.join(tmp, 'index.html'), 'w').write('<link rel=stylesheet href=/tmp/out.css><script src=/tmp/out.js></script>')
    srv = http.server.ThreadingHTTPServer(('127.0.0.1', 8211), functools.partial(H, directory=ROOT)); threading.Thread(target=srv.serve_forever, daemon=True).start()
    try:
        with sync_playwright() as p:
            b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox']); pg = b.new_page(); pg.on('pageerror', lambda e: print('page error', e)); pg.goto('http://127.0.0.1:8211/tmp/index.html')
            print('\n'.join(pg.evaluate('window.heads()')))
            def save(name, *a): open(os.path.join(OUT, name + '.jpg'), 'wb').write(base64.b64decode(pg.evaluate('(a) => window.sheet(...a)', list(a)).split(',')[1])); print(os.path.join(OUT, name + '.jpg'))
            for i in range(0, pg.evaluate('COUNT'), 16): save(f'tall-{i // 16}', '9:16', i, 16, 8, 232)
            over = pg.evaluate('OVER'); save('wide', '16:9', 0, 42, 6, 310, over); save('square', '1:1', 0, 42, 8, 232, over)
            b.close()
    finally: srv.shutdown(); shutil.rmtree(tmp)
main()
