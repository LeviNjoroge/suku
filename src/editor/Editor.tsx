'use client';
import './editor.css';
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import Link from 'next/link';
import type { Aspect, Doc, Source } from '@/engine/types';
import { SIZES, emptyDoc, uid } from '@/engine/types';
import { duration } from '@/engine/timeline';
import { applyOps, type Op } from '@/engine/ops';
import { LOOKS } from '@/engine/looks';
import { autoEdit } from '@/engine/auto';
import { fxById } from '@/engine/effects';
import { CAPTIONS } from '@/engine/captions';
import { supabaseBrowser } from '@/lib/supabase/client';
import { Mark } from '@/ui/Logo';
import { Clock, EdCtx, Icon, clockText, guest, isSample, post, reduce, useClock, useEd, type Ed, type Me, type Msg, type Sel, type Tab } from './ed';
import { Player } from './player';
import { probe, readVoice, strip, type Strip } from './media';
import { CloudStore, LocalStore, defaultStyleId, heal, moveToAccount, type Saved, type Store } from './store';
import { Timeline, removeSel } from './Timeline';
import { Captions, Chat, Effects, Looks, Media, Script, Sound } from './panels';
import { ExportDialog, RecordDialog, ScheduleDialog, StyleDialog } from './dialogs';

const TABS: { id: Tab; name: string }[] = [{ id: 'chat', name: 'Chat' }, { id: 'script', name: 'Script' }, { id: 'looks', name: 'Looks' }, { id: 'captions', name: 'Captions' }, { id: 'effects', name: 'Effects' }, { id: 'sound', name: 'Sound' }, { id: 'media', name: 'Media' }];
const LAST = 'suku.last', keep = (id: string) => { try { localStorage.setItem(LAST, id); } catch { /* private mode */ } };
type Save = 'saved' | 'saving' | 'offline' | 'full';

export default function Editor({ mode, projectId }: { mode: 'try' | 'cloud'; projectId?: string }) {
  const [h, act] = useReducer(reduce, null, () => ({ doc: emptyDoc(), past: [], future: [], key: '', at: 0 }));
  const live = useRef<Doc>(h.doc), [id, setId] = useState(projectId ?? ''), [store, setStore] = useState<Store | null>(null), [me, setMe] = useState<Me>(guest), [player, setPlayer] = useState<Player | null>(null), [strips, setStrips] = useState<Record<string, Strip>>({}), [missing, setMissing] = useState<string[]>([]);
  const [tab, setTab] = useState<Tab>('chat'), [sheet, setSheet] = useState(false), [sel, setSel] = useState<Sel>(null), [msgs, setMsgs] = useState<Msg[]>([]), [note, setNote] = useState(''), [save, setSave] = useState<Save>('saved'), [phase, setPhase] = useState<'load' | 'ready' | 'gone' | 'signin'>('load'), [busy, setBusy] = useState<{ text: string; k: number } | null>(null), [words, setWords] = useState<Record<string, 'working' | 'failed' | undefined>>({}), [dlg, setDlg] = useState<null | 'export' | 'schedule' | 'style' | 'record'>(null), [old, setOld] = useState<Saved[]>([]);
  const clock = useMemo(() => new Clock(), []), blobs = useRef(new Map<string, Blob>()), cv = useRef<HTMLCanvasElement>(null), booted = useRef(false), saved = useRef<Doc | null>(null), noteT = useRef<ReturnType<typeof setTimeout>>(undefined), pend = useRef<Op[]>([]);
  live.current = h.doc; const doc = h.doc;
  const toast = useCallback((s: string) => { setNote(s); clearTimeout(noteT.current); noteT.current = setTimeout(() => setNote(''), 5000); }, []);
  const set = useCallback((d: Doc, key?: string) => { live.current = d; act({ t: 'set', doc: d, key }); }, []);
  const patch = useCallback((f: (d: Doc) => Doc) => { live.current = f(live.current); act({ t: 'patch', f }); }, []);
  const free = useRef(true); free.current = me.plan === 'free';
  const run = useCallback((ops: Op[], key?: string) => {
    // On Free, a whole draft only uses items that Free can export. The sample is exempt.
    const r = { doc: live.current, log: [] as string[], errors: [] as string[] };
    for (const op of ops) { const x = op.op === 'auto_edit' && free.current && !isSample(r.doc) ? { ...autoEdit(r.doc, { look: op.look, freeOnly: true }), errors: [] } : applyOps(r.doc, [op]); r.doc = x.doc; r.log.push(...x.log); r.errors.push(...x.errors); } if (r.log.length) set(r.doc, key); else if (r.errors.length) toast(r.errors[0]); return { log: r.log, errors: r.errors, doc: r.log.length ? r.doc : live.current }; }, [set, toast]);
  const say = useCallback((m: Omit<Msg, 'id'>) => { const i = uid(); setMsgs((x) => [...x, { ...m, id: i }]); return i; }, []);
  const edit = useCallback((i: string, m: Partial<Msg>) => setMsgs((x) => x.map((y) => (y.id === i ? { ...y, ...m } : y))), []);

  /* player */
  useEffect(() => { if (!cv.current) return; const p = new Player(live.current, cv.current); p.onTime = (T) => clock.set(T); p.onState = (s) => clock.play(s); setPlayer(p); if (process.env.NODE_ENV !== 'production') (window as unknown as { __ed: unknown }).__ed = { p, doc: () => live.current }; return () => { p.close(); setPlayer(null); }; }, [clock]);
  useEffect(() => { player?.setDoc(doc); }, [player, doc]);
  useEffect(() => { if (player) { player.watermark = me.plan === 'free'; player.touch(); } }, [player, me]);

  const attach = useCallback(async (p: Player, s: Source, b: Blob, voice?: { sr: number; data: Float32Array } | null) => {
    blobs.current.set(s.id, b); p.addMedia(s.id, s.kind, b, s.w, s.h); strip(b, s.dur, s.w / s.h).then((x) => setStrips((o) => ({ ...o, [s.id]: x }))).catch(() => {});
    if (s.kind === 'video') { const v = voice === undefined ? await readVoice(b, s.dur) : voice; if (v) { await p.mixer.voice(s.id, v); p.remix(); } }
  }, []);

  /** Applies what a link asked for, then shows it. */
  const flush = useCallback((p: Player) => {
    const ops = pend.current, last = ops[ops.length - 1]; pend.current = []; const r = run(ops), f = r.doc.fx[r.doc.fx.length - 1];
    if (last.op === 'add_effect' && f?.kind === last.kind) { setSel({ type: 'fx', id: f.id }); setTab('effects'); p.seek((last.at ?? 0) + f.dur * 0.5); } else { setTab(last.op === 'look' ? 'looks' : 'captions'); p.seek(3); }
  }, [run]);
  const openDoc = useCallback(async (f: File) => {
    try {
      const j = JSON.parse(await f.text()) as Partial<Doc>, cur = live.current; if (!Array.isArray(j?.sources) || !Array.isArray(j.clips)) throw new Error('shape');
      const d = heal(j), ok = (id: string) => d.sources.some((s) => s.id === id);
      d.sources = d.sources.map((s) => ({ ...s, path: cur.sources.find((x) => x.id === s.id)?.path })); d.clips = d.clips.filter((c) => ok(c.src) && c.b > c.a && c.a >= 0); d.words = d.words.filter((w) => ok(w.src)); d.fx = d.fx.filter((x) => ok(x.src) && fxById(x.kind)); d.sfx = d.sfx.filter((x) => ok(x.src));
      const lost: string[] = []; for (const s of d.sources) { if (blobs.current.has(s.id)) continue; const b = s.id === 'sample' ? await fetch('/media/sample-take.mp4').then((r) => r.blob()) : await store?.blob(id, s).catch(() => null); if (b && player) await attach(player, s, b); else lost.push(s.id); }
      set(d); setSel(null); setMissing(lost); toast(lost.length ? `Project opened. Add ${lost.length === 1 ? 'its take' : `its ${lost.length} files`} again: ${d.sources.filter((s) => lost.includes(s.id)).map((s) => s.name).join(', ')}.` : 'Project opened.');
    } catch { toast('That is not a Suku project file.'); }
  }, [player, store, id, attach, set, toast]);

  /* opening a project */
  useEffect(() => {
    if (!player) return; let off = false; const q = new URLSearchParams(location.search), first = !booted.current; booted.current = true;
    void (async () => {
      const m: Me = await fetch('/api/me').then((r) => (r.ok ? r.json() : guest)).then((x) => ({ ...guest, ...x })).catch(() => guest); if (off) return; setMe(m);
      const sb = supabaseBrowser(), local = new LocalStore(); let st: Store = local, pid = '', d: Doc | null = null;
      try {
        if (mode === 'cloud') { if (!m.user || !sb) { setPhase('signin'); return; } st = new CloudStore(sb, m.user.id); pid = projectId!; d = await st.load(pid); if (!d) { setPhase('gone'); return; } }
        else if (q.get('sample')) { pid = 'sample'; d = await sampleDoc(); }
        else { pid = q.get('p') ?? ''; d = pid ? await local.load(pid).catch(() => null) : null; if (!d) { pid = uid(); setOld((await local.list().catch(() => [])).filter((x) => x.id !== 'sample').slice(0, 4)); } }
      } catch (e) { toast((e as Error).message); if (mode === 'cloud') { setPhase('gone'); return; } pid ||= uid(); }
      if (off) return; if (!d?.sources.length) { const def = defaultStyleId(), s = def ? (await st.styles().catch(() => [])).find((x) => x.id === def) : null; d = { ...(d ?? emptyDoc()), ...(s ? { style: s.style } : {}) }; }
      saved.current = d; live.current = d; setId(pid); setStore(st); act({ t: 'reset', doc: d }); player.setDoc(d); setPhase('ready');
      if (mode === 'try' && d.sources.length && pid !== 'sample') keep(pid);
      const lost: string[] = [];
      for (const s of d.sources) { const b = s.id === 'sample' ? await fetch('/media/sample-take.mp4').then((r) => r.blob()).catch(() => null) : await st.blob(pid, s, (k) => setBusy({ text: `Fetching ${s.name}`, k })).catch(() => null); if (off) return; if (b) { await attach(player, s, b).catch(() => lost.push(s.id)); if (s.id === 'sample' && !s.peaks?.length) { const r = await probe(b); patch((x) => ({ ...x, sources: x.sources.map((y) => (y.id === s.id ? { ...y, peaks: r.peaks } : y)) })); } } else lost.push(s.id); }
      setBusy(null); setMissing(lost); if (lost.length) toast('Some takes are not on this device. Add them again under Media.');
      if (first) { const e = q.get('effect'), c = q.get('caption'), l = q.get('look'); if (l) pend.current.push({ op: 'look', id: l }); if (c) pend.current.push({ op: 'captions', patch: { style: c, on: true } }); if (e) pend.current.push({ op: 'add_effect', kind: e, at: 3 }); const x = q.get('fx'); if (x && fxById(x)) pend.current.push({ op: 'add_effect', kind: x, at: 3 }); else if (x && CAPTIONS.some((y) => y.id === x)) pend.current.push({ op: 'captions', patch: { style: x, on: true } }); }
      if (pend.current.length && d.clips.length) flush(player);
    })();
    return () => { off = true; };
  }, [player]); // eslint-disable-line

  /* saving */
  useEffect(() => {
    if (!store || phase !== 'ready' || !id || doc === saved.current || (!doc.sources.length && store.kind === 'local')) return; setSave('saving');
    const t = setTimeout(async () => { try { let th: string | undefined; const c = cv.current; if (c && doc.clips.length) { const s = document.createElement('canvas'); s.width = 180; s.height = Math.round((180 * c.height) / c.width); s.getContext('2d')!.drawImage(c, 0, 0, s.width, s.height); th = s.toDataURL('image/jpeg', 0.7); } await store.save(id, doc, th); saved.current = doc; if (store.kind === 'local' && id !== 'sample') keep(id); setSave('saved'); } catch (e) { setSave((e as Error).name === 'QuotaExceededError' ? 'full' : 'offline'); } }, 900);
    return () => clearTimeout(t);
  }, [doc, store, id, phase]);
  useEffect(() => { const again = () => { if (saved.current !== live.current) patch((d) => ({ ...d })); }; const bye = (e: BeforeUnloadEvent) => { if (saved.current && saved.current !== live.current && live.current.sources.length) e.preventDefault(); }; addEventListener('online', again); addEventListener('beforeunload', bye); return () => { removeEventListener('online', again); removeEventListener('beforeunload', bye); }; }, [patch]);

  const transcribe = useCallback(async (src: string) => {
    const s = live.current.sources.find((x) => x.id === src), sb = supabaseBrowser(); if (!s || !player || !sb || !me.user) return; setWords((w) => ({ ...w, [src]: 'working' }));
    try { const wav = await player.mixer.wav(src); if (!wav) throw new Error('No sound found in that take.'); const c = new CloudStore(sb, me.user.id), path = await c.upload('media', `${me.user.id}/${id}/${src}.wav`, wav), r = await post<{ words: { a: number; b: number; text: string }[]; lang: string }>('/api/transcribe', { path, seconds: Math.ceil(s.dur) }); const d = live.current; set({ ...d, lang: r.lang || d.lang, words: [...d.words.filter((w) => w.src !== src), ...r.words.map((w) => ({ ...w, id: uid(), src }))] }); setWords((w) => ({ ...w, [src]: undefined })); if (!r.words.length) toast('No speech was found in that take.'); }
    catch (e) { setWords((w) => ({ ...w, [src]: 'failed' })); toast((e as Error).message); }
  }, [player, me, id, set, toast]);

  const add = useCallback(async (files: (File | Blob)[], o: { insert?: boolean } = {}) => {
    if (!player || !store || !files.length) return;
    for (const f of files) {
      const name = (f instanceof File ? f.name : 'Take').replace(/\.\w{2,4}$/, '');
      try {
        setBusy({ text: `Reading ${name}`, k: 0 }); const r = await probe(f, (k) => setBusy({ text: `Reading ${name}`, k })), again = live.current.sources.find((x) => missing.includes(x.id) && x.kind === r.kind && Math.abs(x.dur - r.dur) < 0.2);
        const s: Source = again ?? { id: uid(), name, kind: r.kind, dur: r.dur, w: r.w, h: r.h, peaks: r.peaks }; const d = live.current, clip = !again && r.kind === 'video' && !o.insert;
        await attach(player, s, f, r.voice); if (again) { setMissing((m) => m.filter((x) => x !== again.id)); }
        else set({ ...d, title: d.sources.length || d.title !== 'Untitled video' ? d.title : name || d.title, aspect: d.sources.length ? d.aspect : r.w > r.h * 1.2 ? '16:9' : d.aspect, sources: [...d.sources, s], clips: clip ? [...d.clips, { id: uid(), src: s.id, a: 0, b: s.dur }] : d.clips });
        const path = await store.putBlob(id, s, f, (k) => setBusy({ text: `Uploading ${name}`, k })).catch((e: Error) => { toast(store.kind === 'local' ? 'This browser is out of space, so this take will not be here after a reload.' : e.message); return undefined; });
        if (path) patch((x) => ({ ...x, sources: x.sources.map((y) => (y.id === s.id ? { ...y, path } : y)) }));
        if (clip && me.user && me.features.transcribe && r.voice) void transcribe(s.id);
      } catch (e) { toast((e as Error).message); }
    }
    setBusy(null); if (pend.current.length && live.current.clips.length) flush(player);
  }, [flush, player, store, id, missing, me, attach, set, patch, run, toast, transcribe]);

  const firstCut = useCallback((look?: string) => { const l = look ?? (LOOKS.find((x) => x.free && x.id !== 'plain') ?? LOOKS[0])?.id, r = run([{ op: 'auto_edit', ...(l ? { look: l } : {}) }]); say({ role: 'suku', text: r.log.length ? 'Here is a first cut. Play it, then tell me what to change.' : 'I could not make a first cut from this take.', log: r.log, errors: r.errors, after: r.doc }); player?.seek(0); }, [run, say, player]);
  const undo = useCallback(() => act({ t: 'undo' }), []), redo = useCallback(() => act({ t: 'redo' }), []);
  const go = useCallback((t: Tab, open = true) => { setTab(t); if (open) setSheet(true); }, []);
  const ed: Ed = { id, doc, getDoc: () => live.current, set, run, patch, undo, redo, clock, player, store, me, sel, pick: setSel, tab, go, strips, add, missing, msgs, say, edit, toast, firstCut, openDoc, schedule: me.user && store?.kind === 'cloud' ? () => setDlg('schedule') : undefined, move: me.user && store?.kind === 'local' && id !== 'sample' ? () => void move() : undefined, transcribe, words, blob: async (s) => { const b = blobs.current.get(s); if (!b) throw new Error('A take in this video is missing. Add it again under Media.'); return b; } };
  const edRef = useRef(ed); edRef.current = ed;

  /* keyboard */
  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement, typing = t.closest('input:not([type=range]):not([type=checkbox]),textarea,select,[contenteditable]'), x = edRef.current, p = x.player; if (typing || document.querySelector('dialog[open]') || !p) return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey) x.redo(); else x.undo(); return; } if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'y') { e.preventDefault(); x.redo(); return; }
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === ' ') { if (t.closest('[aria-label="Hold to talk"]')) return; if (t.closest('button,a,[role=switch]') && !t.closest('.ed-time,.ed-words')) return; e.preventDefault(); p.toggle(); }
      else if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && !t.closest('input')) { e.preventDefault(); p.seek(p.T + (e.key === 'ArrowLeft' ? -1 : 1) * (e.shiftKey ? 1 : 1 / 30)); }
      else if (e.key === 'Home') p.seek(0); else if (e.key === 'End') p.seek(duration(x.doc)); else if (e.key.toLowerCase() === 's') x.run([{ op: 'split', at: p.T }]); else if (e.key === 'Delete' || e.key === 'Backspace') { if (x.sel) { e.preventDefault(); removeSel(x); } } else if (e.key === 'Escape') { x.pick(null); setSheet(false); }
    };
    addEventListener('keydown', f); return () => removeEventListener('keydown', f);
  }, []);

  const [over, setOver] = useState(false), empty = phase === 'ready' && !doc.sources.length, [W, H] = SIZES[doc.aspect];
  const move = async () => { const sb = supabaseBrowser(); if (!sb || !me.user) return; try { player?.pause(); setBusy({ text: 'Copying to your account', k: 0 }); const n = await moveToAccount(id, live.current, new CloudStore(sb, me.user.id), (k) => setBusy({ text: 'Copying to your account', k })); saved.current = live.current; location.href = `/edit/${n}`; } catch (e) { setBusy(null); toast((e as Error).message); } };
  const Panel = { chat: Chat, script: Script, looks: Looks, captions: Captions, effects: Effects, sound: Sound, media: Media }[tab];
  return (
    <EdCtx.Provider value={ed}>
      <div className={`ed${empty ? ' is-empty' : ''}${sheet ? ' has-sheet' : ''}`} onDragOver={(e) => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); setOver(true); } }} onDragLeave={(e) => { if (!e.relatedTarget) setOver(false); }} onDrop={(e) => { e.preventDefault(); setOver(false); void add([...e.dataTransfer.files]); }}>
        <header className="ed-top">
          <Link href={me.user ? '/app' : '/'} className="ed-home" aria-label={me.user ? 'Your videos' : 'Suku home'}><Mark size={26} /></Link>
          <input className="ed-title" aria-label="Video title" value={doc.title} maxLength={120} onChange={(e) => set({ ...doc, title: e.target.value }, 'title')} />
          {!empty && phase === 'ready' && <><span className={`ed-save ${save}`} role="status">{{ saved: 'Saved', saving: 'Saving', offline: 'Not saved, will retry', full: 'Browser storage is full' }[save]}</span>
            <div className="ed-acts top"><button className="ed-ib" aria-label="Undo" disabled={!h.past.length} onClick={undo}><Icon n="undo" /></button><button className="ed-ib" aria-label="Redo" disabled={!h.future.length} onClick={redo}><Icon n="redo" /></button>
              <select className="ed-aspect" aria-label="Frame shape" value={doc.aspect} onChange={(e) => run([{ op: 'aspect', value: e.target.value as Aspect }])}>{(Object.keys(SIZES) as Aspect[]).map((a) => <option key={a} value={a}>{a}</option>)}</select>
              <button className="ed-b opt" onClick={() => setDlg('style')}>Save style</button>{me.user && store?.kind === 'cloud' && <button className="ed-b opt" onClick={() => setDlg('schedule')}>Schedule</button>}{me.user && store?.kind === 'local' && id !== 'sample' && <button className="ed-b opt" onClick={() => void move()}>Move to my account</button>}
              <button className="ed-b main" disabled={!doc.clips.length} onClick={() => { player?.pause(); setDlg('export'); }}>Export</button></div></>}
        </header>
        <main className="ed-stage" aria-label="Preview">
          <div className="ed-frame" style={{ aspectRatio: `${W}/${H}`, '--ar': W / H } as React.CSSProperties}><canvas ref={cv} role="img" aria-label="Video preview" onClick={() => player?.toggle()} /></div>
          {!empty && <Transport />}
          {empty && <Empty over={over} onFiles={(f) => void add(f)} onRecord={() => setDlg('record')} old={mode === 'try' ? old : []} />}
          {phase === 'load' && <p className="ed-wait busy">Opening the editor</p>}
          {phase === 'gone' && <div className="ed-wait"><p>That project isn't here, or it belongs to another account.</p><a className="ed-b main" href="/app">Your videos</a></div>}
          {phase === 'signin' && <div className="ed-wait"><p>Sign in to open this project.</p><a className="ed-b main" href={`/login?next=${encodeURIComponent(`/edit/${projectId}`)}`}>Sign in</a><a className="ed-b" href="/try">Use the editor without an account</a></div>}
        </main>
        {!empty && phase === 'ready' && <>
          <aside className="ed-side" aria-label={TABS.find((t) => t.id === tab)!.name}><button className="ed-pull" aria-label="Close panel" onClick={() => setSheet(false)}><i /></button><Panel key={tab} /></aside>
          <nav className="ed-tabs" role="tablist" aria-label="Tools">{TABS.map((t) => <button key={t.id} role="tab" aria-selected={tab === t.id} className={tab === t.id && sheet ? 'open' : ''} onClick={() => { if (tab === t.id && sheet && innerWidth < 760) setSheet(false); else go(t.id); }}><Icon n={t.id} /><span>{t.name}</span></button>)}</nav>
          <Timeline /></>}
        {over && !empty && <div className="ed-over">Drop to add to this video</div>}
        {busy && <div className="ed-busy" role="status"><span>{busy.text}</span><progress max={1} value={busy.k || undefined} /></div>}
        {note && <div className="ed-toast" role="status">{note}</div>}
        {dlg === 'export' && <ExportDialog onClose={() => setDlg(null)} />}{dlg === 'schedule' && <ScheduleDialog onClose={() => setDlg(null)} />}{dlg === 'style' && <StyleDialog onClose={() => setDlg(null)} />}{dlg === 'record' && <RecordDialog onClose={() => setDlg(null)} onDone={(f) => void add([f])} />}
      </div>
    </EdCtx.Provider>
  );
}
function Transport() {
  const { player, doc } = useEd(), on = useClock((_, p) => p), t = useClock((T) => clockText(T)), D = duration(doc);
  return <div className="ed-play"><button className="ed-ib" aria-label="Back one second" onClick={() => player?.seek(player.T - 1)}><Icon n="left" /></button><button className="ed-go" aria-label={on ? 'Pause' : 'Play'} onClick={() => player?.toggle()}><Icon n={on ? 'pause' : 'play'} s={22} fill={!on} /></button><button className="ed-ib" aria-label="Forward one second" onClick={() => player?.seek(player.T + 1)}><Icon n="right" /></button><p><b>{t}</b> / {clockText(D)}</p></div>;
}
function Empty({ over, onFiles, onRecord, old }: { over: boolean; onFiles: (f: File[]) => void; onRecord: () => void; old: Saved[] }) {
  const f = useRef<HTMLInputElement>(null);
  return <div className="ed-empty"><div className={`ed-drop${over ? ' over' : ''}`}><Mark size={54} /><h1>Drop your takes here</h1><p>Talk to the camera, make mistakes, keep going. Suku cuts it down.</p><div className="ed-acts"><button className="ed-b main big" onClick={() => f.current?.click()}>Choose files</button><button className="ed-b big" onClick={onRecord}><Icon n="cam" />Record with camera</button></div><a href="/try?sample=1" className="ed-link">Open the sample</a><input ref={f} type="file" accept="video/*,image/*" multiple hidden onChange={(e) => onFiles([...(e.target.files ?? [])])} /><small>Your files stay in this browser. Nothing is uploaded unless you sign in.</small></div>
    {old.length > 0 && <section><h2>Pick up where you left off</h2><ul>{old.map((p) => <li key={p.id}><a href={`/try?p=${p.id}`}>{p.thumb ? <img src={p.thumb} alt="" /> : <span />}<b>{p.title}</b><small>{new Date(p.updated).toLocaleDateString()}</small></a></li>)}</ul></section>}</div>;
}
async function sampleDoc(): Promise<Doc> {
  const s = await fetch('/media/sample-take.json').then((r) => r.json()) as { dur: number; w: number; h: number; words: { a: number; b: number; text: string }[] };
  return { ...emptyDoc('Sample take'), lang: 'en', sources: [{ id: 'sample', name: 'Sample take', kind: 'video', dur: s.dur, w: s.w, h: s.h, peaks: [] }], clips: [{ id: uid(), src: 'sample', a: 0, b: s.dur }], words: s.words.map((w, i) => ({ ...w, id: `s${i}`, src: 'sample' })) };
}
