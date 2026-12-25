'use client';
import { useEffect, useRef, useState } from 'react';
import { duration, keptWords } from '@/engine/timeline';
import { SIZES } from '@/engine/types';
import { Icon, clockText, isSample, paidItems, post, useEd } from './ed';
import { download, exportVideo, fileName, type Exported } from './export';
import { CloudStore } from './store';

export function Sheet({ title, onClose, children, lock }: { title: string; onClose: () => void; children: React.ReactNode; lock?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { const d = ref.current; if (d && !d.open) d.showModal(); }, []);
  return <dialog ref={ref} className="ed-dlg" aria-label={title} onCancel={(e) => { e.preventDefault(); if (!lock) onClose(); }} onClick={(e) => { if (e.target === ref.current && !lock) onClose(); }}><div><header><h2>{title}</h2>{!lock && <button className="ed-ib" aria-label="Close" onClick={onClose}><Icon n="x" /></button>}</header>{children}</div></dialog>;
}

/** One export at a time, shared by download and schedule. */
function useExport() {
  const ed = useEd(), [run, setRun] = useState<{ k: number; note: string } | null>(null), [err, setErr] = useState(''), stop = useRef<AbortController | null>(null);
  useEffect(() => () => stop.current?.abort(), []);
  const go = async (): Promise<Exported | null> => {
    const doc = ed.getDoc(); ed.player?.pause(); setErr(''); setRun({ k: 0, note: 'Getting ready' }); const c = (stop.current = new AbortController());
    try {
      let watermark = true;
      if (ed.me.user) { const r = await post<{ allowed: boolean; watermark: boolean; left: number }>('/api/exports', ed.store?.kind === 'cloud' ? { projectId: ed.id } : {}); if (!r.allowed) throw new Error('You have used every download in your plan this month.'); watermark = r.watermark; }
      const out = await exportVideo({ doc, blob: ed.blob, mix: () => ed.player!.mixer.mix(doc), watermark, signal: c.signal, onProgress: (k, note) => setRun({ k, note }) }); setRun(null); return out;
    } catch (e) { setRun(null); if ((e as Error).name !== 'AbortError') { console.error(e); setErr((e as Error).message || 'The export stopped. Try again.'); } return null; }
  };
  return { run, err, go, cancel: () => stop.current?.abort() };
}
const Bar = ({ k, note }: { k: number; note: string }) => <div className="ed-prog"><progress max={1} value={k} aria-label="Export progress" /><p><span role="status">{note}</span><b>{Math.round(k * 100)}%</b></p></div>;
const Held = ({ names }: { names: string[] }) => <div className="ed-held"><p><b>This edit uses Creator items:</b> {names.join(', ')}.</p><p>Swap them for free ones, or choose Creator to download with them.</p><a className="ed-b main" href="/pricing">See plans</a></div>;

export function ExportDialog({ onClose }: { onClose: () => void }) {
  const ed = useEd(), { doc, me } = ed, x = useExport(), [out, setOut] = useState<Exported | null>(null), [url, setUrl] = useState(''), [W, H] = SIZES[doc.aspect], held = me.plan === 'free' && !isSample(doc) ? paidItems(doc) : [];
  useEffect(() => { if (!out) return; const u = URL.createObjectURL(out.blob); setUrl(u); return () => URL.revokeObjectURL(u); }, [out]);
  return <Sheet title={out ? 'Your video is ready' : 'Export'} onClose={onClose} lock={!!x.run}>
    {out ? <div className="ed-ready"><video src={url || undefined} controls playsInline style={{ aspectRatio: `${W}/${H}` }} /><div><p>{fileName(doc.title, out.ext)}<br /><span className="ed-dim">{W} by {H}, {clockText(out.seconds)}, {(out.blob.size / 1048576).toFixed(1)} MB</span></p><button className="ed-b main" onClick={() => download(out.blob, fileName(doc.title, out.ext))}>Download again</button>{typeof navigator !== 'undefined' && 'canShare' in navigator && navigator.canShare({ files: [new File([out.blob], fileName(doc.title, out.ext), { type: out.blob.type })] }) && <button className="ed-b" onClick={() => { void navigator.share({ files: [new File([out.blob], fileName(doc.title, out.ext), { type: out.blob.type })] }).catch(() => {}); }}>Share</button>}</div></div>
      : x.run ? <><Bar {...x.run} /><p className="ed-dim">Keep this tab open. The video is made on your device.</p><button className="ed-b" onClick={x.cancel}>Cancel</button></>
      : <><label className="ed-field"><span>File name</span><input value={doc.title} onChange={(e) => ed.set({ ...doc, title: e.target.value.slice(0, 120) }, 'title')} /></label><p>{W} by {H}, 30 frames a second, {clockText(duration(doc), false)} long.</p>
        {held.length ? <Held names={held} /> : <>{me.plan === 'free' && <p className="ed-dim">Free downloads carry a small Suku mark. {!me.user && 'You do not need an account.'}</p>}<button className="ed-b main big" disabled={!duration(doc)} onClick={async () => { const r = await x.go(); if (r) { setOut(r); download(r.blob, fileName(doc.title, r.ext)); } }}>Export video</button></>}
        {x.err && <p className="ed-err" role="alert">{x.err}</p>}</>}
  </Sheet>;
}

type Account = { id: string; platform?: string; provider?: string; name?: string; handle?: string; username?: string; status?: string };
export function ScheduleDialog({ onClose }: { onClose: () => void }) {
  const ed = useEd(), { doc, store, me } = ed, cloud = store instanceof CloudStore ? store : null, x = useExport(), held = me.plan === 'free' && !isSample(doc) ? paidItems(doc) : [];
  const [list, setList] = useState<Account[] | null>(null), [on, setOn] = useState<string[]>([]), [cap, setCap] = useState(() => keptWords(doc).slice(0, 24).map((w) => w.text).join(' ')), [up, setUp] = useState<number | null>(null), [err, setErr] = useState(''), [ok, setOk] = useState('');
  const [at, setAt] = useState(() => { const d = new Date(Date.now() + 3600e3); d.setMinutes(Math.ceil(d.getMinutes() / 15) * 15, 0, 0); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16); });
  useEffect(() => { if (!cloud) return; cloud.sb.from('social_accounts').select('*').then(({ data }: { data: Account[] | null }) => setList(data ?? [])); }, [cloud]);
  const send = async () => {
    setErr(''); const when = new Date(at); if (!(when.getTime() > Date.now())) { setErr('Choose a time in the future.'); return; }
    const v = await x.go(); if (!v || !cloud) return;
    try { setUp(0); const path = await cloud.upload('exports', `${cloud.uid}/${ed.id}/${Date.now()}.${v.ext}`, v.blob, setUp); await post('/api/posts', { projectId: ed.id, exportPath: path, caption: cap, title: doc.title, at: when.toISOString(), accounts: on }); setOk(`Scheduled for ${when.toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}.`); } catch (e) { setErr((e as Error).message); } finally { setUp(null); }
  };
  return <Sheet title="Schedule" onClose={onClose} lock={!!x.run || up !== null}>
    {ok ? <><p role="status">{ok}</p><a className="ed-b main" href="/app/schedule">See your schedule</a></> : x.run ? <><Bar {...x.run} /><button className="ed-b" onClick={x.cancel}>Cancel</button></> : up !== null ? <Bar k={up} note="Uploading the finished video" />
      : list === null ? <p className="busy">Finding your accounts</p> : !list.length ? <><p>Connect an account before you schedule a post.</p><a className="ed-b main" href="/app/settings">Connect an account</a></>
      : held.length ? <Held names={held} /> : <form onSubmit={(e) => { e.preventDefault(); void send(); }}>
        <fieldset><legend>Post to</legend>{list.map((a) => <label key={a.id} className="ed-check"><input type="checkbox" checked={on.includes(a.id)} onChange={(e) => setOn(e.target.checked ? [...on, a.id] : on.filter((i) => i !== a.id))} />{a.name ?? a.handle ?? a.username ?? 'Account'} <span className="ed-dim">{a.platform ?? a.provider}</span></label>)}</fieldset>
        <label className="ed-field"><span>Caption</span><textarea rows={4} value={cap} maxLength={2200} onChange={(e) => setCap(e.target.value)} /></label><label className="ed-field"><span>Date and time, your local time</span><input type="datetime-local" value={at} onChange={(e) => setAt(e.target.value)} required /></label>
        <button className="ed-b main big" disabled={!on.length}>Export and schedule</button></form>}
    {(err || x.err) && <p className="ed-err" role="alert">{err || x.err}</p>}
  </Sheet>;
}

export function StyleDialog({ onClose }: { onClose: () => void }) {
  const ed = useEd(), [name, setName] = useState('');
  return <Sheet title="Save this style" onClose={onClose}><form onSubmit={(e) => { e.preventDefault(); if (!name.trim()) return; ed.store?.saveStyle(name.trim(), ed.doc.style).then(() => { ed.toast(`Saved "${name.trim()}". Find it under Looks.`); onClose(); }).catch((x: Error) => ed.toast(x.message)); }}><p className="ed-dim">Keeps the look, captions, colours, music and pace for your next video.</p><label className="ed-field"><span>Name</span><input autoFocus value={name} maxLength={60} onChange={(e) => setName(e.target.value)} /></label><button className="ed-b main big" disabled={!name.trim()}>Save style</button></form></Sheet>;
}

export function RecordDialog({ onClose, onDone }: { onClose: () => void; onDone: (f: File) => void }) {
  const view = useRef<HTMLVideoElement>(null), rec = useRef<MediaRecorder | null>(null), keep = useRef(true), stream = useRef<MediaStream | null>(null), [st, setSt] = useState<'ask' | 'ready' | 'on' | 'work'>('ask'), [err, setErr] = useState(''), [sec, setSec] = useState(0);
  useEffect(() => { let gone = false; navigator.mediaDevices?.getUserMedia({ video: { facingMode: 'user', width: { ideal: 1080 }, height: { ideal: 1920 }, frameRate: { ideal: 30 } }, audio: { echoCancellation: true, noiseSuppression: true } }).then((s) => { if (gone) { s.getTracks().forEach((t) => t.stop()); return; } stream.current = s; if (view.current) view.current.srcObject = s; setSt('ready'); }).catch(() => setErr('Suku needs your camera and microphone to record. Allow them in the browser and try again.')) ?? setErr('This browser cannot record.'); return () => { gone = true; keep.current = false; if (rec.current?.state === 'recording') rec.current.stop(); stream.current?.getTracks().forEach((t) => t.stop()); }; }, []);
  useEffect(() => { if (st !== 'on') return; const t0 = Date.now(), i = setInterval(() => setSec((Date.now() - t0) / 1000), 200); return () => clearInterval(i); }, [st]);
  const start = () => {
    const type = ['video/mp4;codecs=avc1.42E01F,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm'].find((t) => MediaRecorder.isTypeSupported(t)), r = new MediaRecorder(stream.current!, { mimeType: type, videoBitsPerSecond: 9e6 }), parts: Blob[] = []; keep.current = true;
    r.ondataavailable = (e) => parts.push(e.data); r.onstop = async () => { if (!keep.current) return; setSt('work'); const mime = (type ?? 'video/webm').split(';')[0], b = await seekable(new Blob(parts, { type: mime })); onDone(new File([b], `Recording ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}.${b.type.includes('mp4') ? 'mp4' : 'webm'}`, { type: b.type })); onClose(); }; r.start(1000); rec.current = r; setSt('on');
  };
  return <Sheet title="Record a take" onClose={onClose} lock={st === 'on' || st === 'work'}>{err ? <p className="ed-err" role="alert">{err}</p> : <div className="ed-rec"><video ref={view} autoPlay muted playsInline /><p role="status">{st === 'ask' ? 'Waiting for your camera' : st === 'on' ? clockText(sec, false) : st === 'work' ? 'Saving your take' : 'Ready when you are'}</p>{st === 'on' ? <button className="ed-b bad big" onClick={() => rec.current?.stop()}>Stop</button> : <button className="ed-b main big" disabled={st !== 'ready'} onClick={start}>Start recording</button>}</div>}</Sheet>;
}
/** Recorder files often have no length or index. Repack them so scrubbing works. */
async function seekable(b: Blob): Promise<Blob> {
  try { const m = await import('mediabunny'), mp4 = b.type.includes('mp4'), target = new m.BufferTarget(), output = new m.Output({ format: mp4 ? new m.Mp4OutputFormat({ fastStart: 'in-memory' }) : new m.WebMOutputFormat(), target }), c = await m.Conversion.init({ input: new m.Input({ source: new m.BlobSource(b), formats: m.ALL_FORMATS }), output }); if (!c.isValid) return b; await c.execute(); return target.buffer ? new Blob([target.buffer], { type: b.type }) : b; } catch { return b; }
}
