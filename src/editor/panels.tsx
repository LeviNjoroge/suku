'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Fx, Param, Style, Word } from '@/engine/types';
import { uid } from '@/engine/types';
import { alignScript, clipsFromWords, duration, keptWords, norm, toTimeline } from '@/engine/timeline';
import { CAPTIONS } from '@/engine/captions';
import { FONT_LIST } from '@/engine/draw';
import { EFFECTS, MOMENTS, fxById, type ParamDef } from '@/engine/effects';
import { LOOKS } from '@/engine/looks';
import { SOUNDS, renderSound } from '@/engine/sound';
import { GRADES, parseCommand, type Op } from '@/engine/ops';
import { FxPreview } from './catalog-preview';
import { download, fileName } from './export';
import { Icon, Paid, clockText, post, useClock, useEd } from './ed';
import { study } from './media';
import { defaultStyleId, setDefaultStyle, type SavedStyle } from './store';
import { listen } from './voice';

const Head = ({ t, children }: { t: string; children?: React.ReactNode }) => <header className="ed-ph"><h2>{t}</h2>{children}</header>;
const Range = ({ label, v, min, max, step, on, show }: { label: string; v: number; min: number; max: number; step: number; on: (n: number) => void; show?: string }) => <label className="ed-row"><span>{label}</span><input type="range" min={min} max={max} step={step} value={v} onChange={(e) => on(Number(e.target.value))} /><output>{show ?? v}</output></label>;
const Switch = ({ label, v, on }: { label: string; v: boolean; on: (b: boolean) => void }) => <label className="ed-row ed-switch"><span>{label}</span><input type="checkbox" role="switch" checked={v} onChange={(e) => on(e.target.checked)} /></label>;
const Color = ({ label, v, on }: { label: string; v: string; on: (s: string) => void }) => <label className="ed-row"><span>{label}</span><input type="color" value={/^#[0-9a-f]{6}$/i.test(v) ? v : '#ffb000'} onChange={(e) => on(e.target.value)} /><output>{v || 'Auto'}</output></label>;

/* ---- Chat ---- */
const TRY = ['Cut the pauses and the filler words', 'Make the captions bigger', 'Add music', 'Zoom in at 5 seconds'];
export function Chat() {
  const ed = useEd(), { doc, msgs, me } = ed, [text, setText] = useState(''), [hear, setHear] = useState<null | 'on' | 'work'>(null), end = useRef<HTMLDivElement>(null), stop = useRef<null | (() => void)>(null);
  const [mic, setMic] = useState(false);
  useEffect(() => setMic((me.user && me.features.transcribe && !!navigator.mediaDevices) || 'SpeechRecognition' in window || 'webkitSpeechRecognition' in window), [me]);
  useEffect(() => { end.current?.scrollIntoView({ block: 'nearest' }); }, [msgs]);
  const send = async (raw: string) => {
    const t = raw.trim(); if (!t) return; setText(''); const history = msgs.filter((m) => !m.busy).slice(-10).map(({ role, text }) => ({ role, text })); ed.say({ role: 'you', text: t }); const cur = ed.getDoc();
    if (!cur.clips.length) { ed.say({ role: 'suku', text: 'Add a take first, then tell me what to change.' }); return; }
    const done = (reply: string, ops: Op[], id?: string) => { const r = ops.length ? ed.run(ops) : null, m = { text: r && !r.log.length && r.errors.length ? 'I could not make that change.' : reply, log: r?.log, errors: r?.errors, after: r?.doc, busy: false }; if (id) ed.edit(id, m); else ed.say({ role: 'suku', ...m }); };
    const own = parseCommand(cur, t); if (own) { done(own.reply, own.ops); return; }
    if (!me.features.chat || !me.user) { ed.say({ role: 'suku', text: `I can't work that one out here. ${me.features.chat ? 'Sign in for free-form chat, or try' : 'These work right now:'} "cut the pauses", "put FOCUS behind me when I say one", "captions to yellow", "make it square", "warmer", "remove 'okay so'".` }); return; }
    const id = ed.say({ role: 'suku', text: 'Working on it', busy: true });
    try { const r = await post<{ reply: string; ops: Op[] }>('/api/chat', { message: t, doc: { ...cur, sources: cur.sources.map(({ peaks: _, ...s }) => s) }, history }); done(r.reply, r.ops, id); } catch (e) { ed.edit(id, { text: (e as Error).message, busy: false }); }
  };
  const talk = async () => { if (hear) return; setHear('on'); try { const l = await listen(ed); stop.current = () => { setHear('work'); l.stop(); }; const t = await l.text; if (t) await send(t); else ed.toast('I did not catch that. Hold the button while you speak.'); } catch (e) { ed.toast((e as Error).message); } finally { setHear(null); stop.current = null; } };
  const quiet = () => { const f = () => { if (stop.current) stop.current(); else if (n++ < 20) setTimeout(f, 100); }; let n = 0; f(); };
  return (
    <div className="ed-chat">
      <div className="ed-msgs" role="log" aria-label="Conversation">
        <Start />
        {msgs.map((m) => <div key={m.id} className={`ed-msg ${m.role}${m.busy ? ' busy' : ''}`}><p>{m.text}</p>{!!m.log?.length && <ul>{m.log.map((l, i) => <li key={i}><Icon n="check" s={14} />{l}</li>)}</ul>}{!!m.errors?.length && <ul className="bad">{m.errors.map((l, i) => <li key={i}>{l}</li>)}</ul>}{m.after && m.after === doc && <button className="ed-link" onClick={() => { ed.undo(); ed.edit(m.id, { after: undefined, text: `${m.text} (undone)` }); }}>Undo this</button>}</div>)}
        {doc.clips.length > 0 && msgs.length < 3 && <div className="ed-tries"><p>Things you can say</p>{TRY.map((t) => <button key={t} onClick={() => void send(t)}>{t}</button>)}</div>}
        <div ref={end} />
      </div>
      <form className="ed-say" onSubmit={(e) => { e.preventDefault(); void send(text); }}>
        <label className="sr" htmlFor="ed-say">Tell Suku what to change</label>
        <textarea id="ed-say" rows={1} value={text} placeholder={hear === 'on' ? 'Listening' : hear ? 'Writing it down' : 'Tell Suku what to change'} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void send(text); } }} />
        {mic && <button type="button" className={`ed-round${hear ? ' on' : ''}`} aria-label="Hold to talk" title="Hold to talk" onPointerDown={(e) => { e.preventDefault(); addEventListener('pointerup', quiet, { once: true }); void talk(); }} onKeyDown={(e) => { if (e.key === ' ' && !e.repeat) { e.preventDefault(); void talk(); } }} onKeyUp={(e) => { if (e.key === ' ') quiet(); }}><Icon n="mic" /></button>}
        <button className="ed-round go" aria-label="Send" disabled={!text.trim()}><Icon n="up" /></button>
      </form>
    </div>
  );
}
/** What is left before a first cut. */
function Start() {
  const ed = useEd(), { doc, me } = ed, takes = doc.sources.filter((s) => s.kind === 'video' && doc.clips.some((c) => c.src === s.id)), [paste, setPaste] = useState<string | null>(null), [script, setScript] = useState('');
  if (!takes.length || doc.style.look !== 'plain' || doc.fx.length > 0) return null;
  const mute = takes.filter((s) => !doc.words.some((w) => w.src === s.id)), auto = me.user && me.features.transcribe;
  return (
    <div className="ed-start">
      <h3>{mute.length ? 'What did you say?' : 'Ready for a first cut'}</h3>
      {mute.length ? <p>Captions, word cuts and most effects follow your words.</p> : <p>{doc.words.length} words, {clockText(duration(doc), false)} long. Suku will trim the pauses, add captions and place a few effects.</p>}
      {mute.map((s) => <div key={s.id} className="ed-mute"><b>{s.name}</b>
        {!s.peaks?.length || Math.max(...s.peaks) < 0.01 ? <span>No sound found in this take.</span> : ed.words[s.id] === 'working' ? <span className="busy">Writing down your words</span> : <div>
          {auto ? <button className="ed-b" onClick={() => void ed.transcribe(s.id)}>{ed.words[s.id] === 'failed' ? 'Try transcribing again' : 'Transcribe'}</button> : !me.user ? <a className="ed-b" href={`/login?next=${encodeURIComponent(`/try?p=${ed.id}`)}`}>Sign in to transcribe</a> : null}
          <button className="ed-b" onClick={() => { setPaste(paste === s.id ? null : s.id); setScript(''); }}>Paste the script</button></div>}
        {paste === s.id && <form onSubmit={(e) => { e.preventDefault(); const w = alignScript(s.id, script, s.peaks ?? [], s.dur); if (w.length) { const d = ed.getDoc(); ed.set({ ...d, words: [...d.words.filter((x) => x.src !== s.id), ...w] }); setPaste(null); ed.toast(`${w.length} words placed by loudness. Check the timing in Script.`); } }}><label htmlFor="ed-script">Type or paste exactly what you say</label><textarea id="ed-script" rows={5} value={script} onChange={(e) => setScript(e.target.value)} autoFocus /><button className="ed-b main" disabled={!script.trim()}>Place the words</button></form>}
      </div>)}
      {!auto && me.user && mute.length > 0 && <p className="ed-dim">Automatic transcription is not switched on for this site yet.</p>}
      <button className="ed-b main big" onClick={() => ed.firstCut()}>Make the first cut</button>
    </div>
  );
}

/* ---- Script ---- */
export function Script() {
  const ed = useEd(), { doc, player, run, set } = ed, [pick, setPick] = useState<[number, number] | null>(null), [fix, setFix] = useState<string | null>(null), [q, setQ] = useState(''), drag = useRef(false);
  const ws = useMemo(() => { const order = [...new Set(doc.clips.map((c) => c.src))]; return [...doc.words].sort((a, b) => order.indexOf(a.src) - order.indexOf(b.src) || a.a - b.a); }, [doc]);
  const kept = useMemo(() => new Map(keptWords(doc).map((w) => [w.id, w])), [doc]);
  const now = useClock((T) => { for (const w of kept.values()) if (T >= w.A - 0.02 && T < w.B + 0.06) return w.id; return ''; });
  const find = norm(q), found = useMemo(() => (find ? ws.filter((w) => norm(w.text).includes(find)) : []), [find, ws]);
  useEffect(() => { const u = () => { drag.current = false; }; addEventListener('pointerup', u); return () => removeEventListener('pointerup', u); }, []);
  if (!ws.length) return <div className="ed-p"><Head t="Script" /><p className="ed-dim">No words yet. Transcribe a take or paste its script from the Chat tab.</p><button className="ed-b" onClick={() => ed.go('chat')}>Open Chat</button></div>;
  const sel = pick ? ws.slice(Math.min(...pick), Math.max(...pick) + 1) : [], on = sel.filter((w) => kept.has(w.id));
  const restore = (xs: Word[]) => {
    const want = new Set([...kept.keys(), ...xs.map((w) => w.id)]), order = [...new Set([...doc.clips.map((c) => c.src), ...xs.map((w) => w.src)])]; let clips = doc.clips;
    for (const s of new Set(xs.map((w) => w.src))) { const src = doc.sources.find((x) => x.id === s)!, mine = clipsFromWords({ ...doc, clips: [{ id: 'x', src: s, a: 0, b: src.dur }] }, (w) => want.has(w.id), doc.style.gap), at = clips.findIndex((c) => c.src === s); clips = clips.filter((c) => c.src !== s); clips = at < 0 ? [...clips, ...mine] : [...clips.slice(0, at), ...mine, ...clips.slice(at)]; }
    void order; set({ ...doc, clips }); setPick(null);
  };
  return (
    <div className="ed-p ed-script">
      <Head t="Script"><input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a word" aria-label="Find a word" onKeyDown={(e) => { if (e.key === 'Enter' && found.length) { const i = found.findIndex((w) => (kept.get(w.id)?.A ?? -1) > ed.clock.T + 0.05), w = found[Math.max(0, i)], T = kept.get(w.id)?.A; if (T !== undefined) player?.seek(T + 0.01); } }} />{find && <span className="ed-dim">{found.length} found</span>}</Head>
      <p className="ed-dim">Tap a word to jump there. Drag across words to cut them, double tap to correct one.</p>
      <div className="ed-words" lang={doc.lang === 'auto' ? undefined : doc.lang}>
        {ws.map((w, i) => fix === w.id ? <input key={w.id} className="ed-fix" autoFocus defaultValue={w.text} size={Math.max(4, w.text.length)} aria-label={`Correct "${w.text}"`} onBlur={(e) => { const t = e.target.value.trim(); setFix(null); if (t && t !== w.text) run([{ op: 'set_word', id: w.id, text: t }]); }} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') setFix(null); }} />
          : <button key={w.id} className={['w', !kept.has(w.id) && 'cut', w.hl && 'hl', now === w.id && 'now', pick && i >= Math.min(...pick) && i <= Math.max(...pick) && 'sel', find && norm(w.text).includes(find) && 'hit'].filter(Boolean).join(' ')} aria-label={kept.has(w.id) ? w.text : `${w.text}, cut`}
            onPointerDown={(e) => { if (e.shiftKey && pick) { setPick([pick[0], i]); return; } drag.current = true; setPick([i, i]); if (e.pointerType !== 'mouse') e.currentTarget.releasePointerCapture?.(e.pointerId); }} onPointerEnter={() => { if (drag.current) setPick((p) => [p?.[0] ?? i, i]); }}
            onClick={(e) => { if (e.detail === 0) setPick([i, i]); const T = kept.get(w.id)?.A; if (T !== undefined) player?.seek(T + 0.01); }} onDoubleClick={() => setFix(w.id)}
            onKeyDown={(e) => { if (e.shiftKey && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) { e.preventDefault(); e.stopPropagation(); setPick((p) => [p?.[0] ?? i, Math.max(0, Math.min(ws.length - 1, (p?.[1] ?? i) + (e.key === 'ArrowRight' ? 1 : -1)))]); } if ((e.key === 'Delete' || e.key === 'Backspace') && on.length) { e.preventDefault(); e.stopPropagation(); run([{ op: 'remove_words', ids: on.map((x) => x.id) }]); setPick(null); } }}>{w.text}</button>)}
      </div>
      {sel.length > 0 && <div className="ed-pop" role="toolbar" aria-label="Selected words"><span>{sel.length === 1 ? `"${sel[0].text}"` : `${sel.length} words`}</span>
        {on.length > 0 && <button className="ed-b" onClick={() => { run([{ op: 'remove_words', ids: on.map((w) => w.id) }]); setPick(null); }}>Cut</button>}
        {on.length < sel.length && <button className="ed-b" onClick={() => restore(sel.filter((w) => !kept.has(w.id)))}>Restore</button>}
        <button className="ed-b" onClick={() => run([{ op: 'highlight', ids: sel.map((w) => w.id), on: !sel.every((w) => w.hl) }])}><Icon n="key" s={16} />Key word</button>
        {sel.length === 1 && <button className="ed-b" onClick={() => setFix(sel[0].id)}>Correct</button>}
        <button className="ed-ib" aria-label="Clear selection" onClick={() => setPick(null)}><Icon n="x" s={18} /></button></div>}
    </div>
  );
}

/* ---- Looks and saved styles ---- */
export function Looks() {
  const ed = useEd(), { doc, run, me } = ed, [mine, setMine] = useState<SavedStyle[]>([]), [name, setName] = useState(''), [learn, setLearn] = useState<null | { busy: string } | { name: string; notes: string[]; style: Style }>(null), [link, setLink] = useState(''), file = useRef<HTMLInputElement>(null);
  const load = () => { ed.store?.styles().then(setMine).catch(() => {}); }; useEffect(load, [ed.store]); // eslint-disable-line
  const apply = (s: Style) => { const d = ed.getDoc(); ed.set({ ...d, style: { ...d.style, ...s, caption: { ...d.style.caption, ...s.caption } } }); };
  const save = async (n: string, s: Style) => { try { await ed.store?.saveStyle(n, s); ed.toast(`Saved "${n}".`); load(); } catch (e) { ed.toast((e as Error).message); } };
  const read = async (f: File) => {
    setLearn({ busy: 'Reading the video' });
    try {
      const s = await study(f, (k) => setLearn({ busy: `Studying the edit, ${Math.round(k * 100)}%` })), base = ed.getDoc().style; let out: { name: string; notes: string[]; style: Partial<Style> } | null = null;
      if (me.user && me.features.chat) out = await post<{ name: string; notes: string[]; style: Partial<Style> }>('/api/learn', { frames: s.frames, stats: { cutsPerMin: s.cutsPerMin, dur: s.dur } }).catch(() => null);
      if (!out) { const fast = s.cutsPerMin > 24, mid = s.cutsPerMin > 10; out = { name: fast ? 'Quick cuts' : mid ? 'Steady pace' : 'Slow and calm', notes: [`About ${s.cutsPerMin} cuts a minute`, fast ? 'Pauses kept very short, two words to a caption line' : mid ? 'Short pauses, three words to a line' : 'Room to breathe, longer caption lines', s.light < 0.32 ? 'Dark picture, so a darker grade' : s.light > 0.62 ? 'Bright picture, so a warm grade' : 'Even light, so colours are left alone', 'Measured on this device from timing and brightness only'], style: { gap: fast ? 0.22 : mid ? 0.4 : 0.7, grade: s.light < 0.32 ? 'dusk' : s.light > 0.62 ? 'warm' : 'none', caption: { ...base.caption, perLine: fast ? 2 : mid ? 3 : 5, size: fast ? 1.2 : 1 } } }; }
      setLearn({ name: out.name, notes: out.notes, style: { ...base, ...out.style, caption: { ...base.caption, ...out.style.caption } } });
    } catch (e) { setLearn(null); ed.toast((e as Error).message); }
  };
  return (
    <div className="ed-p"><Head t="Looks" />
      <div className="ed-cards">{LOOKS.map((l) => <button key={l.id} className={`ed-card${doc.style.look === l.id ? ' on' : ''}`} aria-pressed={doc.style.look === l.id} onClick={() => run([{ op: 'look', id: l.id }])}><FxPreview kind="look" id={l.id} /><b>{l.name}{!l.free && <Paid />}</b><small>{l.note}</small></button>)}</div>
      <section className="ed-sec"><h3>Colour</h3><div className="ed-chips">{GRADES.map((g) => <button key={g} aria-pressed={doc.style.grade === g} onClick={() => run([{ op: 'style', patch: { grade: g } }])}>{g === 'none' ? 'Natural' : g[0].toUpperCase() + g.slice(1)}</button>)}</div>
        {doc.style.grade !== 'none' && <Range label="Strength" v={doc.style.gradeAmount} min={0} max={1} step={0.05} show={`${Math.round(doc.style.gradeAmount * 100)}%`} on={(n) => run([{ op: 'style', patch: { gradeAmount: n } }], 'gradeAmount')} />}
        <Color label="Accent" v={doc.style.accent} on={(v) => run([{ op: 'style', patch: { accent: v } }], 'accent')} /><Color label="Dark tone" v={doc.style.ink} on={(v) => run([{ op: 'style', patch: { ink: v } }], 'ink')} />
        <label className="ed-row"><span>Effect font</span><select value={doc.style.font} onChange={(e) => run([{ op: 'style', patch: { font: e.target.value } }])}>{FONT_LIST.map((f) => <option key={f} value={f}>{f.replace(' Variable', '')}</option>)}</select></label>
        <label className="ed-row"><span>Your handle</span><input value={doc.handle} placeholder="yourname" onChange={(e) => ed.set({ ...doc, handle: e.target.value.slice(0, 40) }, 'handle')} /></label></section>
      <section className="ed-sec"><h3>Your styles</h3>
        {mine.length ? <ul className="ed-list">{mine.map((s) => <li key={s.id}><button className="ed-link" onClick={() => apply(s.style)}>{s.name}</button><button className="ed-b sm" aria-pressed={!!s.isDefault} onClick={() => { setDefaultStyle(defaultStyleId() === s.id ? null : s.id); load(); }}>{s.isDefault ? 'Used for new videos' : 'Use for new videos'}</button><button className="ed-ib" aria-label={`Delete ${s.name}`} onClick={() => { void ed.store?.dropStyle(s.id).then(load); }}><Icon n="trash" s={18} /></button></li>)}</ul> : <p className="ed-dim">Save how this video looks and use it again on the next one.</p>}
        <form className="ed-inline" onSubmit={(e) => { e.preventDefault(); if (name.trim()) { void save(name.trim(), doc.style); setName(''); } }}><input value={name} onChange={(e) => setName(e.target.value)} placeholder="Name this style" aria-label="Name this style" maxLength={60} /><button className="ed-b" disabled={!name.trim()}>Save</button></form></section>
      <section className="ed-sec"><h3>Learn from a reference video</h3><p className="ed-dim">Choose a file you are allowed to use. Suku studies the pace, light and lettering. It never copies footage or words.</p>
        {learn && 'busy' in learn ? <p className="busy">{learn.busy}</p> : learn ? <div className="ed-learn"><b>{learn.name}</b><ul>{learn.notes.map((n) => <li key={n}>{n}</li>)}</ul><button className="ed-b main" onClick={() => { apply(learn.style); ed.toast('Style applied.'); }}>Apply it</button><button className="ed-b" onClick={() => void save(learn.name, learn.style)}>Save it</button><button className="ed-b" onClick={() => setLearn(null)}>Close</button></div>
          : <><button className="ed-b" onClick={() => file.current?.click()}>Choose a video</button><input ref={file} type="file" accept="video/*" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void read(f); }} />
            <label className="ed-link-in"><span className="sr">Paste a link</span><input value={link} onChange={(e) => setLink(e.target.value)} placeholder="Or paste a link" /></label>{/\w\.\w|https?:/i.test(link) && <p className="ed-note" role="status">Suku can't download videos from social links. Make a screen recording of the video and choose that file instead.</p>}</>}
      </section>
    </div>
  );
}

/* ---- Captions ---- */
export function Captions() {
  const { doc, run } = useEd(), c = doc.style.caption, set = (patch: Partial<typeof c>, key?: string) => run([{ op: 'captions', patch }], key);
  return <div className="ed-p"><Head t="Captions" /><Switch label="Show captions" v={c.on} on={(on) => set({ on })} />
    <div className="ed-cards three">{CAPTIONS.map((x) => <button key={x.id} title={x.note} className={`ed-card${c.style === x.id ? ' on' : ''}`} aria-pressed={c.style === x.id} onClick={() => set({ style: x.id, on: true })}><FxPreview kind="caption" id={x.id} /><b>{x.name}{!x.free && <Paid />}</b></button>)}</div>
    <section className="ed-sec"><h3>Adjust</h3><Range label="Size" v={c.size} min={0.5} max={2} step={0.05} show={`${Math.round(c.size * 100)}%`} on={(size) => set({ size }, 'csize')} /><Range label="Position" v={c.y} min={0.1} max={0.92} step={0.01} show={`${Math.round(c.y * 100)}%`} on={(y) => set({ y }, 'cy')} /><Range label="Words a line" v={c.perLine} min={1} max={8} step={1} on={(perLine) => set({ perLine }, 'cper')} />
      <Color label="Words" v={c.color} on={(color) => set({ color }, 'ccol')} /><Color label="Key words" v={c.accent} on={(accent) => set({ accent }, 'cacc')} /><Switch label="Capitals" v={c.upper} on={(upper) => set({ upper })} /></section></div>;
}

/* ---- Effects ---- */
/** The most visual ones lead; the rest keep the catalogue's order. */
const LEAD = ['back-word', 'studio', 'split-board', 'sticker', 'headline', 'tick-list', 'back-count', 'chat', 'word-wall', 'versus', 'rays', 'bars', 'grid-hall', 'slam', 'corner'];
const rank = (e: { id: string; layer: string }) => { const i = LEAD.indexOf(e.id); return i >= 0 ? i : e.layer === 'camera' ? 99 : LEAD.length; };
const Field = ({ d, v, on, list }: { d: ParamDef; v: Param; on: (v: Param) => void; list: { id: string; name: string }[] }) => {
  if (d.type === 'number') return <Range label={d.label} v={Number(v)} min={d.min ?? 0} max={d.max ?? 1} step={(d.max ?? 1) - (d.min ?? 0) > 10 ? 1 : 0.01} on={on} />;
  if (d.type === 'color') return <Color label={d.label} v={String(v)} on={on} />;
  if (d.type === 'select') return <label className="ed-row"><span>{d.label}</span><select value={String(v)} onChange={(e) => on(e.target.value)}>{d.options?.map((o) => <option key={o}>{o}</option>)}</select></label>;
  if (d.type === 'source') return <label className="ed-row"><span>{d.label}</span><select value={String(v)} onChange={(e) => on(e.target.value)}><option value="">Choose media</option>{list.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>;
  if (d.type === 'lines') return <label className="ed-field"><span>{d.label}, one per line</span><textarea rows={4} value={String(v).split('|').join('\n')} onChange={(e) => on(e.target.value.split('\n').join('|'))} /></label>;
  return <label className="ed-field"><span>{d.label}</span><input value={String(v)} onChange={(e) => on(e.target.value)} /></label>;
};
function Inspector({ f }: { f: Fx }) {
  const ed = useEd(), def = fxById(f.kind), at = toTimeline(ed.doc, f.src, f.t); if (!def) return null;
  const media = ed.doc.sources.map((s) => ({ id: s.id, name: s.name }));
  return <section className="ed-insp" aria-label={`${def.name} settings`}><header><button className="ed-ib" aria-label="Back to all effects" onClick={() => ed.pick(null)}><Icon n="left" /></button><h2>{def.name}</h2>{!def.free && <Paid />}</header><p className="ed-dim">{def.blurb}</p>
    {def.params.map((d) => <Field key={d.key} d={d} v={f.p[d.key] ?? d.default} list={media} on={(v) => { const cur = ed.getDoc(); ed.set({ ...cur, fx: cur.fx.map((x) => (x.id === f.id ? { ...x, p: { ...x.p, [d.key]: v } } : x)) }, `p-${f.id}-${d.key}`); }} />)}
    <Range label="Starts" v={Math.round((at?.T ?? 0) * 100) / 100} min={0} max={Math.max(0.1, Math.round(duration(ed.doc) * 100) / 100)} step={0.05} show={clockText(at?.T ?? 0)} on={(n) => ed.run([{ op: 'update_effect', id: f.id, at: n }], `at-${f.id}`)} />
    <Range label="Lasts" v={f.dur} min={0.3} max={Math.max(8, def.dur * 2)} step={0.1} show={`${f.dur.toFixed(1)} s`} on={(n) => ed.run([{ op: 'update_effect', id: f.id, dur: n }], `du-${f.id}`)} />
    <div className="ed-acts"><button className="ed-b" onClick={() => { if (at) { ed.player?.seek(at.T); void ed.player?.play(); } }}><Icon n="play" s={16} />Play from here</button><button className="ed-b" onClick={() => { const n = { ...f, id: uid(), p: { ...f.p } }, d = ed.getDoc(); ed.set({ ...d, fx: [...d.fx, { ...n, t: f.t + f.dur }] }); ed.pick({ type: 'fx', id: n.id }); }}>Copy</button><button className="ed-b bad" onClick={() => { ed.run([{ op: 'remove_effect', id: f.id }]); ed.pick(null); }}>Remove</button></div></section>;
}
export function Effects() {
  const ed = useEd(), { doc, sel } = ed, [q, setQ] = useState(''), [m, setM] = useState(''), f = sel?.type === 'fx' ? doc.fx.find((x) => x.id === sel.id) : undefined;
  if (f) return <div className="ed-p"><Inspector f={f} /></div>;
  const s = q.trim().toLowerCase(), list = EFFECTS.filter((e) => (!m || e.moment === m) && (!s || `${e.name} ${e.blurb} ${e.say} ${e.moment}`.toLowerCase().includes(s))).sort((a, b) => rank(a) - rank(b));
  return <div className="ed-p"><Head t="Effects"><input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search effects" aria-label="Search effects" /></Head>
    <div className="ed-chips scroll"><button aria-pressed={!m} onClick={() => setM('')}>All</button>{MOMENTS.map((x) => <button key={x} aria-pressed={m === x} onClick={() => setM(m === x ? '' : x)}>{x}</button>)}</div>
    {list.length ? <div className="ed-cards">{list.map((e) => <button key={e.id} className="ed-card" title={e.say} onClick={() => { const r = ed.run([{ op: 'add_effect', kind: e.id, at: ed.clock.T }]); const n = r.doc.fx[r.doc.fx.length - 1]; if (r.log.length && n) { ed.pick({ type: 'fx', id: n.id }); if (!ed.clock.playing) ed.player?.seek(ed.clock.T + Math.min(0.6, e.dur / 2)); } else ed.toast(r.errors[0] ?? 'Add a take first.'); }} disabled={!doc.clips.length}><FxPreview kind="effect" id={e.id} /><b>{e.name}{!e.free && <Paid />}</b><small>{e.blurb}</small></button>)}</div> : <p className="ed-dim">Nothing matches "{q}".</p>}</div>;
}

/* ---- Sound ---- */
let ac: AudioContext | null = null, playing: AudioBufferSourceNode | null = null;
function hearIt(id: string) { ac ??= new AudioContext(); void ac.resume(); playing?.stop(); playing = null; const d = renderSound(id, 48000), n = Math.min(d.length, 48000 * 6), b = ac.createBuffer(1, n, 48000); b.copyToChannel(d.slice(0, n) as Float32Array<ArrayBuffer>, 0); const s = ac.createBufferSource(); s.buffer = b; s.connect(ac.destination); s.start(); playing = s; }
export function Sound() {
  const ed = useEd(), { doc, run, sel } = ed, hit = sel?.type === 'sfx' ? doc.sfx.find((x) => x.id === sel.id) : undefined;
  const row = (s: (typeof SOUNDS)[number], end: React.ReactNode) => <li key={s.id}><button className="ed-ib" aria-label={`Hear ${s.name}`} onClick={() => hearIt(s.id)}><Icon n="play" s={18} fill /></button><div><b>{s.name}</b><small>{s.note}</small></div>{end}</li>;
  return <div className="ed-p"><Head t="Sound" /><Switch label="Sound effects" v={doc.style.sounds} on={(sounds) => run([{ op: 'style', patch: { sounds } }])} />
    {hit && <section className="ed-sec"><h3>{SOUNDS.find((s) => s.id === hit.sound)?.name}</h3><Range label="Level" v={hit.gain} min={0} max={1} step={0.05} show={`${Math.round(hit.gain * 100)}%`} on={(gain) => ed.set({ ...doc, sfx: doc.sfx.map((x) => (x.id === hit.id ? { ...x, gain } : x)) }, `g-${hit.id}`)} /><button className="ed-b bad" onClick={() => { run([{ op: 'remove_sound', id: hit.id }]); ed.pick(null); }}>Remove</button></section>}
    <section className="ed-sec"><h3>Music</h3><ul className="ed-list snd">{SOUNDS.filter((s) => s.kind === 'bed').map((s) => row(s, <button className="ed-b sm" aria-pressed={doc.style.music === s.id} onClick={() => run([{ op: 'music', id: doc.style.music === s.id ? 'none' : s.id }])}>{doc.style.music === s.id ? 'In use' : 'Use'}</button>))}</ul>
      {doc.style.music !== 'none' && <Range label="Level" v={doc.style.musicGain} min={0} max={1} step={0.05} show={`${Math.round(doc.style.musicGain * 100)}%`} on={(gain) => run([{ op: 'music', id: doc.style.music, gain }], 'mgain')} />}</section>
    <section className="ed-sec"><h3>Hits</h3><p className="ed-dim">Added at the playhead.</p><ul className="ed-list snd">{SOUNDS.filter((s) => s.kind === 'hit').map((s) => row(s, <button className="ed-b sm" disabled={!doc.clips.length} onClick={() => run([{ op: 'add_sound', sound: s.id, at: ed.clock.T }])}>Add</button>))}</ul></section></div>;
}

/* ---- Media ---- */
export function Media() {
  const ed = useEd(), { doc } = ed, file = useRef<HTMLInputElement>(null), ins = useRef<HTMLInputElement>(null), proj = useRef<HTMLInputElement>(null), inserts = EFFECTS.filter((e) => e.params.some((p) => p.type === 'source'));
  const drop = (id: string) => { const d = ed.getDoc(), clips = d.clips.filter((c) => c.src !== id); ed.set({ ...d, clips, words: d.words.filter((w) => w.src !== id), sources: d.sources.filter((s) => s.id !== id), fx: d.fx.filter((f) => f.src !== id && !Object.values(f.p).includes(id)), sfx: d.sfx.filter((f) => f.src !== id) }); };
  return <div className="ed-p"><Head t="Media" /><div className="ed-acts"><button className="ed-b main" onClick={() => file.current?.click()}><Icon n="plus" s={18} />Add takes</button><button className="ed-b" onClick={() => ins.current?.click()}>Add pictures or cutaways</button></div>
    <input ref={file} type="file" accept="video/*" multiple hidden onChange={(e) => { const f = [...(e.target.files ?? [])]; e.target.value = ''; void ed.add(f); }} /><input ref={ins} type="file" accept="image/*,video/*" multiple hidden onChange={(e) => { const f = [...(e.target.files ?? [])]; e.target.value = ''; void ed.add(f, { insert: true }); }} />
    {!doc.sources.length && <p className="ed-dim">Nothing here yet.</p>}
    <ul className="ed-media">{doc.sources.map((s) => { const used = doc.clips.some((c) => c.src === s.id), t = ed.strips[s.id]; return <li key={s.id}><span className="ed-th" style={t ? { backgroundImage: `url(${t.url})`, backgroundSize: `${t.n * 100}% 100%`, backgroundPosition: `${t.n > 1 ? (Math.floor(t.n / 3) / (t.n - 1)) * 100 : 0}% 0`, aspectRatio: `${t.w}/${t.h}` } : undefined} /><div><b>{s.name}</b><small>{ed.missing.includes(s.id) ? 'File missing on this device' : s.kind === 'image' ? `Picture, ${s.w} by ${s.h}` : `${clockText(s.dur)}, ${s.w} by ${s.h}`}</small>
      <div className="ed-acts">{s.kind === 'video' && !used && <button className="ed-b sm" onClick={() => { const d = ed.getDoc(); ed.set({ ...d, clips: [...d.clips, { id: uid(), src: s.id, a: 0, b: s.dur }] }); }}>Add to the end</button>}
        {doc.clips.length > 0 && !(used && doc.sources.length === 1) && inserts.length > 0 && <label className="ed-ins"><span className="sr">Show {s.name} at the playhead as</span><select value="" onChange={(e) => { const x = inserts.find((i) => i.id === e.target.value); if (!x) return; const k = x.params.find((p) => p.type === 'source')!.key, r = ed.run([{ op: 'add_effect', kind: x.id, at: ed.clock.T, params: { [k]: s.id } }]), n = r.doc.fx[r.doc.fx.length - 1]; if (n) { ed.pick({ type: 'fx', id: n.id }); ed.go('effects', false); } }}><option value="">Show at the playhead as</option>{inserts.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}</select></label>}
        <button className="ed-ib" aria-label={`Remove ${s.name}`} disabled={used && new Set(doc.clips.map((c) => c.src)).size < 2} onClick={() => drop(s.id)}><Icon n="trash" s={18} /></button></div></div></li>; })}</ul>
    <section className="ed-sec"><h3>Project file</h3><p className="ed-dim">Holds the edit and the transcript, not the footage. Keep your takes to open it on another device.</p><div className="ed-acts">
      <button className="ed-b" disabled={!doc.sources.length} onClick={() => download(new Blob([JSON.stringify({ ...doc, sources: doc.sources.map(({ path: _, ...s }) => s) })], { type: 'application/json' }), fileName(doc.title, 'suku.json'))}>Save project file</button><button className="ed-b" onClick={() => proj.current?.click()}>Open project file</button>
      {ed.schedule && <button className="ed-b" onClick={ed.schedule}>Schedule a post</button>}{ed.move && <button className="ed-b" onClick={ed.move}>Move to my account</button>}</div>
      <input ref={proj} type="file" accept=".json,application/json" hidden aria-label="Open project file" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void ed.openDoc(f); }} /></section></div>;
}
