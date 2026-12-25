'use client';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { lines } from '../engine/captions';
import { alignScript } from '../engine/timeline';
import { Heard, clock, hear, save, short, speech } from './media-tools';
import { shots } from './shots';
import { WORDS } from './sample';

const SAMPLE = WORDS.map((w) => w.text).join(' ');
const CLEAN = 'Three small changes made my videos better. One. I stopped cutting pauses by hand. Two, I put the big word behind me, not on my face. Three. I saved my style once, and now every video starts from it. My editing time went down by 70 percent. Try it on your next take.';

function useHear() {
  const [h, setH] = useState<Heard | null>(null), [busy, setBusy] = useState(false), [err, setErr] = useState('');
  const load = async (get: () => Promise<Blob>, name: string) => { setBusy(true); setErr(''); try { setH(await hear(await get(), name)); } catch (e) { setH(null); setErr(e instanceof Error ? e.message : 'That file did not open.'); } setBusy(false); };
  return { h, busy, err, load, clear: () => setH(null) };
}
function Drop({ busy, onFile, onSample, name }: { busy: boolean; onFile: (f: File) => void; onSample?: () => void; name?: string }) {
  const id = useId(), [over, setOver] = useState(false);
  return (
    <div className={over ? 's-drop is-over' : 's-drop'} onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); const f = e.dataTransfer.files[0]; if (f) onFile(f); }}>
      <input id={id} className="sr" type="file" accept="video/*,audio/*" onChange={(e) => { const f = e.target.files?.[0]; if (f) onFile(f); e.target.value = ''; }} />
      <label htmlFor={id} className="btn ghost">{busy ? 'Listening' : name ? 'Choose another file' : 'Choose a video or audio file'}</label>
      {onSample && <button type="button" className="s-textlink" disabled={busy} onClick={onSample}>Use the sample take</button>}
      <p>{name ?? 'Or drop one here. It is read on this device and never uploaded.'}</p>
    </div>
  );
}
const sampleBlob = async () => (await fetch('/media/sample-take.mp4')).blob();

export function PauseTool() {
  const { h, busy, err, load } = useHear(), [gap, setGap] = useState(0.45), cv = useRef<HTMLCanvasElement>(null);
  const regs = useMemo(() => (h ? speech(h, gap) : []), [h, gap]), kept = regs.reduce((n, [a, b]) => n + b - a, 0);
  useEffect(() => {
    const el = cv.current, c = el?.getContext('2d'); if (!el || !c || !h) return;
    const W = (el.width = el.clientWidth * 2), H = (el.height = 160), top = h.peaks.reduce((m, p) => Math.max(m, p), 0.001), n = Math.floor(W / 7);
    c.clearRect(0, 0, W, H);
    c.fillStyle = '#ffb000'; c.fillRect(0, 0, W, H); c.fillStyle = '#1f4bff'; for (const [a, b] of regs) c.fillRect((a / h.dur) * W, 0, ((b - a) / h.dur) * W, H);
    for (let i = 0; i < n; i++) { const t = ((i + 0.5) / n) * h.dur, a = Math.floor((i / n) * h.peaks.length), b = Math.max(a + 1, Math.floor(((i + 1) / n) * h.peaks.length)); let m = 0; for (let j = a; j < b; j++) m = Math.max(m, h.peaks[j] ?? 0); const v = Math.max(4, (m / top) * (H - 34)); c.fillStyle = regs.some(([x, y]) => t >= x && t < y) ? '#ffffff' : '#0b1526'; c.fillRect(i * 7 + 2, (H - v) / 2, 3, v); }
  }, [h, regs]);
  return (
    <div className="s-tool">
      <Drop busy={busy} name={h?.name} onFile={(f) => load(async () => f, f.name)} onSample={() => load(sampleBlob, 'The Suku sample take')} />
      {err && <p className="s-err" role="alert">{err}</p>}
      {h && <div className="s-result">
        <p className="s-big" role="status"><strong>{short(h.dur - kept)}</strong> of {short(h.dur)} is silence you could cut</p>
        <canvas ref={cv} role="img" aria-label={`${regs.length} stretches of speech with the silences between them marked`} />
        <p className="s-key"><i className="k1" />Speech, {short(kept)}<i className="k2" />Silence, {short(h.dur - kept)}</p>
        <label className="s-field">Only count pauses longer than <output>{gap.toFixed(2)} seconds</output><input type="range" min={0.25} max={1.5} step={0.05} value={gap} onChange={(e) => setGap(+e.target.value)} /></label>
        <p className="s-fine">A little silence is kept on each side of your words so they do not sound clipped. Loud rooms can hide a pause, so treat this as a close estimate.</p>
      </div>}
    </div>
  );
}

export function ShotTool() {
  const [text, setText] = useState(CLEAN), [wpm, setWpm] = useState(150), list = useMemo(() => shots(text, wpm), [text, wpm]);
  const total = list.reduce((n, s) => n + s.secs, 0), cell = (s: string) => `"${s.replace(/"/g, '""').replace(/^([=+\-@])/, "'$1")}"`;
  return (
    <div className="s-tool">
      <label className="s-field">Your script<textarea rows={6} value={text} onChange={(e) => setText(e.target.value)} /></label>
      <label className="s-field">How fast you talk <output>{wpm} words a minute</output><input type="range" min={100} max={210} step={5} value={wpm} onChange={(e) => setWpm(+e.target.value)} /></label>
      {list.length ? <><p className="s-big" role="status"><strong>{list.length} {list.length === 1 ? 'shot' : 'shots'}</strong>, about {short(total)}</p>
        <ol className="s-shots">{list.map((s, i) => <li key={i}><p>{s.line}</p><dl><div><dt>Frame</dt><dd>{s.frame}</dd></div><div><dt>Add</dt><dd>{s.add}</dd></div><div><dt>Length</dt><dd>{s.secs.toFixed(1)}s</dd></div></dl>{s.warn && <p className="s-warn">{s.warn}</p>}</li>)}</ol>
        <button type="button" className="btn" onClick={() => save('shot-list.csv', ['Shot,Line,Frame,Add,Seconds', ...list.map((s, i) => [i + 1, cell(s.line), cell(s.frame), cell(s.add), s.secs.toFixed(1)].join(','))].join('\r\n'), 'text/csv')}>Download as a spreadsheet</button></>
        : <p className="s-fine">Paste a script and the shots appear here.</p>}
    </div>
  );
}

export function CaptionTool() {
  const [text, setText] = useState(CLEAN), [len, setLen] = useState('20'), [per, setPer] = useState(4), { h, busy, err, load, clear } = useHear();
  const dur = h?.dur ?? Math.max(0, Number(len) || 0);
  const cues = useMemo(() => (dur > 0 && text.trim() ? lines(alignScript('file', text, h?.peaks ?? [], dur).map((w) => ({ ...w, A: w.a, B: w.b })), per, per > 5 ? 42 : 26).map((l) => ({ a: l.A, b: Math.min(dur, l.B), s: l.words.map((w) => w.text).join(' ') })).filter((c) => c.b > c.a) : []), [text, dur, h, per]);
  const srt = cues.map((c, i) => `${i + 1}\r\n${clock(c.a)} --> ${clock(c.b)}\r\n${c.s}\r\n`).join('\r\n');
  return (
    <div className="s-tool">
      <label className="s-field">What is said in the video<textarea rows={6} value={text} onChange={(e) => setText(e.target.value)} /></label>
      <div className="s-row">
        {!h && <label className="s-field">Length of the video, in seconds<input type="number" inputMode="decimal" min={1} max={36000} value={len} onChange={(e) => setLen(e.target.value)} /></label>}
        <label className="s-field">Words on screen at once <output>up to {per}</output><input type="range" min={1} max={9} value={per} onChange={(e) => setPer(+e.target.value)} /></label>
      </div>
      <Drop busy={busy} name={h ? `Timed to the pauses in ${h.name}` : undefined} onFile={(f) => load(async () => f, f.name)} onSample={() => { setText(SAMPLE); load(sampleBlob, 'the sample take'); }} />
      {h && <button type="button" className="s-textlink" onClick={clear}>Go back to typing the length</button>}
      {err && <p className="s-err" role="alert">{err}</p>}
      {cues.length > 0 && <><p className="s-big" role="status"><strong>{cues.length} captions</strong> over {short(dur)}</p><pre className="s-pre" tabIndex={0} aria-label="Caption file preview">{srt}</pre>
        <button type="button" className="btn" onClick={() => save('captions.srt', srt, 'application/x-subrip')}>Download captions.srt</button></>}
      <p className="s-fine">The words are spread across the parts where someone is talking. Without a file, they are spread evenly over the length you type, so check the timing before you post.</p>
    </div>
  );
}

export function ListTool() {
  const [about, setAbout] = useState(''), [who, setWho] = useState(''), [goal, setGoal] = useState('30'), [copied, setCopied] = useState(false);
  const md = `# Editing checklist for a talking video

Video: ${about.trim() || '(what it is about)'}
For: ${who.trim() || '(who should watch it)'}
Target length: ${goal} seconds

## The cut
- [ ] The first sentence says what the viewer gets. Anything before it is gone.
- [ ] Every false start is removed and the last good try is kept.
- [ ] Pauses over about half a second are closed, apart from the ones that land a point.
- [ ] No word is clipped at the start or the end. Listen with headphones.
- [ ] One idea is removed because the video works without it.

## The words on screen
- [ ] Captions are in the lower middle, clear of the app's buttons and text.
- [ ] They can be read on a phone at arm's length, over the lightest and darkest frame.
- [ ] Names, numbers and places are spelled correctly.
- [ ] Only the word that matters in each line is coloured.

## The picture
- [ ] Nothing covers the eyes or the mouth.
- [ ] There is a change of size, angle or picture when the subject changes.
- [ ] Each effect marks a number, a name, a list or a turn. The rest are deleted.

## The sound
- [ ] Music drops under the voice and does not fight it.
- [ ] The video still makes sense with the sound off.

## Before posting
- [ ] Watched once from start to end on a phone without stopping.
- [ ] The ending asks for one thing only.

## Prompt to paste into an editing assistant
You are helping me edit a vertical video of one person talking to camera.
Subject: ${about.trim() || '[subject]'}. Viewer: ${who.trim() || '[viewer]'}. Aim for ${goal} seconds.
Work from the transcript below, in this order:
1. List the sentences to cut, with a reason for each. Keep my words exactly as I said them.
2. Mark the pauses to close, and the pauses to leave because they help a point land.
3. Choose up to four moments that need something on screen. For each, give the exact words, what appears and when it leaves.
4. Name the one word to colour in each caption line.
Do not invent facts, numbers or quotes. If a line is unclear, ask me about it.

Transcript:
[paste it here]
`;
  return (
    <div className="s-tool">
      <div className="s-row"><label className="s-field">What the video is about<input type="text" value={about} onChange={(e) => setAbout(e.target.value)} placeholder="Pricing your first job" /></label><label className="s-field">Who it is for<input type="text" value={who} onChange={(e) => setWho(e.target.value)} placeholder="New freelancers" /></label><label className="s-field">Target length<select value={goal} onChange={(e) => setGoal(e.target.value)}>{['15', '30', '45', '60', '90'].map((x) => <option key={x} value={x}>{x} seconds</option>)}</select></label></div>
      <pre className="s-pre" tabIndex={0} aria-label="Checklist preview">{md}</pre>
      <div className="s-actions"><button type="button" className="btn" onClick={() => save('talking-video-checklist.md', md, 'text/markdown')}>Download the checklist</button><button type="button" className="btn ghost" onClick={() => navigator.clipboard?.writeText(md).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000); }, () => {})}>{copied ? 'Copied' : 'Copy it'}</button></div>
    </div>
  );
}
