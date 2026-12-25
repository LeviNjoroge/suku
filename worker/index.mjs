// Turns queued render_jobs into MP4s by opening the site's own /render page in headless Chrome,
// so a render here matches a download in the editor frame for frame.
import { createClient } from '@supabase/supabase-js';
import { chromium } from 'playwright-core';

const need = (k) => process.env[k] || (console.error(`Set ${k}`), process.exit(1));
const SITE = need('SITE_URL').replace(/\/$/, ''), db = createClient(need('SUPABASE_URL'), need('SUPABASE_SECRET_KEY'), { auth: { persistSession: false } });
const LIMIT = Number(process.env.RENDER_TIMEOUT_MS) || 15 * 60_000, IDLE = Number(process.env.POLL_MS) || 5000;
let stopping = false;
for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => { stopping = true; });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const must = ({ data, error }) => { if (error) throw new Error(error.message); return data; };

async function render(job) {
  const project = must(await db.from('projects').select('doc').eq('id', job.project_id).eq('user_id', job.user_id).single());
  const urls = {};
  for (const s of project.doc.sources ?? []) {
    // A document can be edited by its owner, so only files in that person's own folder are ever signed.
    if (!s.path || !s.path.startsWith(`${job.user_id}/`) || s.path.includes('..')) throw new Error('The footage for this project is not in the cloud. Open it in Suku and let it upload first.');
    const r = await db.storage.from('media').createSignedUrl(s.path, 7200);
    if (r.error) throw new Error('Some footage is missing. It may have been cleared after 60 days.');
    urls[s.id] = r.data.signedUrl;
  }
  const path = `${job.user_id}/${job.project_id}/${Date.now()}.mp4`;
  const up = must(await db.storage.from('exports').createSignedUploadUrl(path));
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, channel: process.env.CHROME_PATH ? undefined : 'chrome', headless: true, args: ['--autoplay-policy=no-user-gesture-required', ...(process.env.CHROME_ARGS?.split(' ') ?? [])] });
  try {
    const page = await browser.newPage();
    page.setDefaultTimeout(LIMIT);
    await page.goto(`${SITE}/render`, { waitUntil: 'load', timeout: 60_000 });
    await page.waitForFunction(() => typeof window.__suku?.render === 'function', null, { timeout: 60_000 });
    const work = page.evaluate((a) => window.__suku.render(a), { doc: project.doc, urls, watermark: job.watermark, uploadUrl: up.signedUrl });
    let timer; const late = new Promise((_, no) => { timer = setTimeout(() => no(new Error('The render took too long.')), LIMIT); });
    const out = await Promise.race([work, late]).finally(() => clearTimeout(timer));
    if (out.base64) must(await db.storage.from('exports').upload(path, Buffer.from(out.base64, 'base64'), { contentType: 'video/mp4', upsert: true }));
    if (!out.bytes) throw new Error('The render came out empty.');
    return { path, bytes: out.bytes };
  } finally { await browser.close().catch(() => {}); }
}
async function once() {
  const [job] = must(await db.rpc('claim_render')) ?? [];
  if (!job) return false;
  console.log('render', job.id, 'try', job.attempts);
  try {
    const r = await render(job);
    must(await db.from('render_jobs').update({ status: 'done', output_path: r.path, bytes: r.bytes, error: null }).eq('id', job.id));
    console.log('done', job.id, r.bytes);
  } catch (e) {
    const last = job.attempts >= 3, message = String(e?.message ?? e).split('\n')[0].replace(/https?:\S+/g, '').slice(0, 300);
    await db.from('render_jobs').update({ status: last ? 'failed' : 'queued', error: message }).eq('id', job.id);
    if (last) await db.rpc('adjust_usage', { uid: job.user_id, kind: 'exports', delta: -1 }); // a failed render is not a used download
    console.error(last ? 'failed' : 'will retry', job.id, message);
  }
  return true;
}
if (process.env.ONCE) { await once(); process.exit(0); }
while (!stopping) { let did = false; try { did = await once(); } catch (e) { console.error('queue', e?.message); } if (!did) await sleep(IDLE); }
