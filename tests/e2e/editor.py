"""Editor check: sample -> first cut -> effects -> chat -> export -> ffprobe, plus screenshots.
Run a server first:  npx next dev -p 3101 ;  python3 tests/e2e/editor.py [base-url] [out-dir]"""
import json, pathlib, subprocess, sys
from playwright.sync_api import sync_playwright

BASE = sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:3101'
OUT = pathlib.Path(sys.argv[2] if len(sys.argv) > 2 else '/tmp/suku-e2e'); OUT.mkdir(parents=True, exist_ok=True)
errors = []
STATE = "() => { const d = __ed.doc(); return { fx: d.fx.length, clips: d.clips.length, sources: d.sources.length, words: d.words.length, look: d.style.look, dur: d.clips.reduce((n, c) => n + c.b - c.a, 0), aspect: d.aspect, cap: d.style.caption } }"

def watch(page):
    page.add_init_script("addEventListener('DOMContentLoaded', () => { const s = document.createElement('style'); s.textContent = 'nextjs-portal{display:none!important}'; document.head.append(s) })")  # dev badge covers the tabs
    page.on('pageerror', lambda e: errors.append(f'pageerror: {e}'))
    page.on('console', lambda m: errors.append(f'console: {m.text[:300]}') if m.type == 'error' and 'net::ERR' not in m.text else None)

with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--autoplay-policy=no-user-gesture-required', '--enable-unsafe-swiftshader'])
    page = b.new_page(viewport={'width': 1440, 'height': 900}, accept_downloads=True); watch(page)
    page.goto(f'{BASE}/try', wait_until='domcontentloaded'); page.get_by_role('heading', name='Drop your takes here').wait_for(timeout=90000); page.screenshot(path=OUT / 'empty.png')
    page.goto(f'{BASE}/try?sample=1', wait_until='domcontentloaded')
    page.get_by_role('button', name='Make the first cut').wait_for(timeout=90000); page.wait_for_function("() => __ed.doc().sources[0]?.peaks?.length > 0", timeout=60000)
    before = page.evaluate(STATE); page.screenshot(path=OUT / 'loaded.png')
    page.get_by_role('button', name='Make the first cut').click(); page.wait_for_timeout(1500); first = page.evaluate(STATE)
    assert first['dur'] < before['dur'], (before, first)
    say = page.get_by_label('Tell Suku what to change')
    say.fill('make the captions bigger'); say.press('Enter'); page.wait_for_timeout(500); chat = page.evaluate(STATE); assert chat['cap']['size'] > first['cap']['size'], chat
    page.get_by_role('button', name='Undo this').last.click(); page.wait_for_timeout(300); assert page.evaluate(STATE)['cap']['size'] == first['cap']['size']
    page.keyboard.press('Escape')
    page.get_by_role('button', name='Play', exact=True).click(); page.wait_for_timeout(3000); page.get_by_role('button', name='Pause', exact=True).click()
    T = page.evaluate('() => __ed.p.T'); assert 1 < T < 5, T
    page.get_by_role('tab', name='Effects').click(); page.wait_for_timeout(3500); page.screenshot(path=OUT / 'effects.png')
    page.locator('.ed-card').first.click(); page.wait_for_timeout(1500); assert page.evaluate(STATE)['fx'] == first['fx'] + 1; page.screenshot(path=OUT / 'inspector.png')
    for t in ['Script', 'Looks', 'Captions', 'Sound', 'Media']:
        page.get_by_role('tab', name=t).click(); page.wait_for_timeout(1500); page.screenshot(path=OUT / f'{t.lower()}.png')
    page.get_by_role('tab', name='Script').click(); page.locator('.ed-words .w:not(.cut)').nth(4).click(); w0 = page.evaluate(STATE)['dur']
    page.get_by_role('button', name='Cut', exact=True).click(); page.wait_for_timeout(300); assert page.evaluate(STATE)['dur'] < w0; page.keyboard.press('Control+z'); page.wait_for_timeout(200); assert abs(page.evaluate(STATE)['dur'] - w0) < 1e-6
    n = page.evaluate(STATE)['clips']; page.evaluate("() => { const c = __ed.doc().clips[0]; __ed.p.seek((c.b - c.a) / 2) }"); page.locator('.ed-ruler').click(position={'x': 3, 'y': 5}); page.evaluate("() => { const c = __ed.doc().clips[0]; __ed.p.seek((c.b - c.a) / 2) }"); page.keyboard.press('s'); page.wait_for_timeout(300); assert page.evaluate(STATE)['clips'] == n + 1; page.keyboard.press('Control+z'); page.wait_for_timeout(1200)
    want = page.evaluate(STATE)['dur']
    page.get_by_role('button', name='Export', exact=True).click()
    with page.expect_download(timeout=560000) as dl: page.get_by_role('button', name='Export video').click()
    f = OUT / dl.value.suggested_filename; dl.value.save_as(f); page.wait_for_timeout(500); page.screenshot(path=OUT / 'ready.png')
    info = json.loads(subprocess.check_output(['ffprobe', '-v', 'error', '-show_streams', '-show_format', '-of', 'json', str(f)])); s = {x['codec_type']: x for x in info['streams']}
    print(f.name, s['video']['codec_name'], s['audio']['codec_name'], s['video']['width'], s['video']['height'], s['video']['r_frame_rate'], info['format']['duration'], 'timeline', want)
    assert (s['video']['codec_name'], s['audio']['codec_name'], s['video']['width'], s['video']['height']) == ('h264', 'aac', 1080, 1920); assert abs(float(info['format']['duration']) - want) < 0.12
    page.close()
    ph = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, has_touch=True, is_mobile=True).new_page(); watch(ph)
    ph.goto(f'{BASE}/try?sample=1', wait_until='domcontentloaded'); ph.get_by_role('tab', name='Chat').click(timeout=90000); ph.wait_for_timeout(500); ph.get_by_role('button', name='Make the first cut').click(); ph.wait_for_timeout(1200); ph.screenshot(path=OUT / 'phone-chat.png')
    ph.get_by_role('tab', name='Chat').click(); ph.evaluate('() => __ed.p.seek(3)'); ph.wait_for_timeout(1500); ph.screenshot(path=OUT / 'phone.png'); ph.get_by_role('tab', name='Effects').click(); ph.wait_for_timeout(3000); ph.screenshot(path=OUT / 'phone-effects.png')
    assert ph.evaluate('() => document.documentElement.scrollWidth') <= 390
    b.close()
print('errors:', *(sorted(set(errors)) or ['none']), sep='\n  ')
print('PASS')
