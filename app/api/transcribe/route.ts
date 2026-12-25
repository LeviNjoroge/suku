import { NextResponse } from 'next/server';
import { z } from 'zod';
import { features } from '@/server/env';
import { body, call, fail, requireCaller, route } from '@/server/http';
import { adjust, take } from '@/server/usage';
export const runtime = 'nodejs';
export const maxDuration = 300;

const Input = z.object({ path: z.string().min(3).max(400), seconds: z.number().positive().max(4 * 3600), lang: z.string().max(8).optional() });
type W = { text: string; start: number | null; end: number | null; type: string };

export const POST = route(async (req) => {
  const { path, seconds, lang } = await body(req, Input);
  const me = await requireCaller();
  if (!features().transcribe) fail('not_configured', "Transcription isn't set up on this site yet.");
  if (!path.startsWith(`${me.id}/`) || path.includes('..')) fail('bad_request', 'That file is not in your folder.');
  // The browser's number is only a first guess. An uncompressed 16k mono wav cannot lie about its length.
  const cut = path.lastIndexOf('/'), name = path.slice(cut + 1);
  const { data: found } = await me.db.storage.from('media').list(path.slice(0, cut), { search: name, limit: 5 });
  const size = Number(found?.find((f) => f.name === name)?.metadata?.size ?? 0);
  const claimed = Math.max(seconds, /\.wav$/i.test(name) ? size / 32000 : 0) / 60;
  const took = await take(me.db, 'minutes', claimed);
  if (!took.allowed) fail('upgrade', `This take is ${claimed.toFixed(1)} minutes and you have ${took.left.toFixed(1)} left this month.`);
  let done = false;
  try {
    const signed = await me.db.storage.from('media').createSignedUrl(path, 900);
    if (signed.error || !signed.data) return fail('bad_request', 'We could not find that audio. Upload it again.');
    const form = new FormData();
    form.set('model_id', process.env.STT_MODEL || 'scribe_v3');
    form.set('source_url', signed.data.signedUrl);
    form.set('timestamps_granularity', 'word');
    form.set('tag_audio_events', 'false');
    if (lang && lang !== 'auto') form.set('language_code', lang);
    const r = await call(`${process.env.ELEVENLABS_BASE_URL || 'https://api.elevenlabs.io'}/v1/speech-to-text`, {
      method: 'POST', headers: { 'xi-api-key': process.env.ELEVENLABS_API_KEY! }, body: form, timeout: 280_000 });
    if (!r.ok) { console.error('[suku] transcribe status', r.status); return fail('failed', 'The transcription service did not answer. Your minutes were not used. Try again.'); }
    const words = ((r.json.words ?? []) as W[]).filter((w) => w.type === 'word' && w.start != null && w.end != null && w.text.trim())
      .map((w) => ({ a: w.start!, b: Math.max(w.end!, w.start! + 0.02), text: w.text.trim() }));
    const real = Math.max(Number(r.json.audio_duration_secs) || 0, words.at(-1)?.b ?? 0) / 60;
    done = true;
    await adjust(me.id, 'minutes', Number(r.json.audio_duration_secs) ? real - claimed : Math.max(0, real - claimed));
    return NextResponse.json({ words, lang: String(r.json.language_code ?? lang ?? 'auto') });
  } finally {
    if (!done) await adjust(me.id, 'minutes', -claimed);
    await me.db.storage.from('media').remove([path]).catch(() => {});
  }
});
