import type { Ed } from './ed';
import { post } from './ed';
import { wav16 } from './mixcore';
import { CloudStore } from './store';
type Rec = { lang: string; interimResults: boolean; onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void; onerror: (e: { error: string }) => void; onend: () => void; start(): void; stop(): void };
/** Hold-to-talk. Uses the account's transcription when there is one, otherwise the browser's own. */
export async function listen(ed: Ed): Promise<{ stop: () => void; text: Promise<string> }> {
  const cloud = ed.store instanceof CloudStore ? ed.store : null;
  if (ed.me.user && ed.me.features.transcribe && cloud) {
    const s = await navigator.mediaDevices.getUserMedia({ audio: true }).catch(() => { throw new Error('Allow the microphone to talk to Suku.'); }), r = new MediaRecorder(s), parts: Blob[] = []; r.ondataavailable = (e) => parts.push(e.data);
    const text = new Promise<string>((ok, no) => { r.onstop = async () => { s.getTracks().forEach((t) => t.stop()); try { const b = await new OfflineAudioContext(1, 1, 16000).decodeAudioData(await new Blob(parts).arrayBuffer()), path = `${cloud.uid}/${ed.id}/say-${Date.now()}.wav`; await cloud.upload('media', path, new Blob([wav16({ sr: 16000, data: b.getChannelData(0) })], { type: 'audio/wav' })); const j = await post<{ words: { text: string }[] }>('/api/transcribe', { path, seconds: Math.ceil(b.duration) }); void cloud.sb.storage.from('media').remove([path]); ok(j.words.map((w) => w.text).join(' ')); } catch (e) { no(e as Error); } }; });
    r.start(); return { stop: () => r.stop(), text };
  }
  const w = window as unknown as Record<string, new () => Rec>, C = w.SpeechRecognition ?? w.webkitSpeechRecognition; if (!C) throw new Error('This browser cannot listen. Type it instead.');
  const r = new C(); r.lang = navigator.language; r.interimResults = false; let out = '';
  const text = new Promise<string>((ok, no) => { r.onresult = (e) => { out = Array.from(e.results).map((x) => x[0].transcript).join(' '); }; r.onerror = (e) => no(new Error(e.error === 'not-allowed' ? 'Allow the microphone to talk to Suku.' : 'I did not catch that. Try again or type it.')); r.onend = () => ok(out); });
  r.start(); return { stop: () => r.stop(), text };
}
