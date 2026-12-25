import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as E from '../../src/engine/index.ts';
import type { Doc } from '../../src/engine/types.ts';
import type { Op } from '../../src/engine/ops.ts';

const take = JSON.parse(readFileSync(new URL('../../public/media/sample-take.json', import.meta.url), 'utf8'));
const make = (): Doc => {
  const d = E.emptyDoc('Test');
  d.sources = [{ id: 's', name: 'take', kind: 'video', dur: take.dur, w: take.w, h: take.h }, { id: 'pic', name: 'pic', kind: 'image', dur: 0, w: 800, h: 600 }];
  d.words = take.words.map((w: { a: number; b: number; text: string }, i: number) => ({ ...w, id: `w${i}`, src: 's' }));
  d.clips = [{ id: 'c0', src: 's', a: 0, b: take.dur }];
  return d;
};
const text = (d: Doc) => E.keptWords(d).map((w) => w.text).join(' ');
const near = (a: number, b: number, e = 1e-6) => assert.ok(Math.abs(a - b) <= e, `${a} is not near ${b}`);
const ok = (d: Doc, ...ops: Op[]) => { const r = E.applyOps(d, ops); assert.deepEqual(r.errors, []); return r; };

test('timeline: source and timeline times agree', () => {
  const d = make(); d.clips = [{ id: 'a', src: 's', a: 2, b: 5 }, { id: 'b', src: 's', a: 10, b: 12 }];
  near(E.duration(d), 5); near(E.toTimeline(d, 's', 11)!.T, 4); near(E.clipAt(d, 4)!.t, 11);
  const cut = E.toTimeline(d, 's', 7)!; near(cut.T, 3); assert.equal(cut.exact, false);
  assert.equal(E.toTimeline(d, 's', 13), null); near(E.anchor(d, 3.5).t, 10.5);
  near(E.duration({ ...d, clips: E.cutRange(d, 1, 4) }), 2); assert.equal(E.splitAt(d, 1).length, 3);
});

test('auto edit cleans the sample take', () => {
  const d = make(), before = JSON.stringify(d), r = E.autoEdit(d), t = text(r.doc);
  assert.equal(JSON.stringify(d), before, 'input changed');
  assert.ok(!/\bUm\b/.test(t), t); assert.equal(t.match(/Two, I put the/g)?.length, 1, t); assert.match(t, /Two, I put the big word behind me/);
  assert.ok(E.duration(r.doc) < take.dur - 5, `still ${E.duration(r.doc)}s`);
  const ws = E.keptWords(r.doc); for (let i = 1; i < ws.length; i++) assert.ok(ws[i].A - ws[i - 1].B < r.doc.style.gap + 0.02, `pause before ${ws[i].text}`);
  assert.deepEqual(r.doc.fx.filter((f) => f.kind === 'step-badge').map((f) => f.p.n), [1, 2, 3]);
  assert.ok(r.doc.fx.some((f) => f.kind === 'headline')); assert.equal(r.doc.fx.find((f) => f.kind === 'count-up')?.p.value, '70%');
  assert.ok(r.doc.words.filter((w) => w.hl).length <= ws.length / 5);
  const over = r.doc.fx.filter((f) => E.fxById(f.kind)!.layer !== 'camera').map((f) => { const a = E.toTimeline(r.doc, f.src, f.t)!.T; return [a, a + f.dur]; }).sort((a, b) => a[0] - b[0]);
  for (let i = 1; i < over.length; i++) assert.ok(over[i][0] >= over[i - 1][1], 'two overlays at once');
  assert.ok(r.log.length > 3);
  for (const l of E.LOOKS) assert.ok(E.autoEdit(d, { look: l.id }).doc.fx.length > 2, l.id);
});

test('auto edit: no words uses loudness; duplicate takes keep the best', () => {
  const d = make(); d.words = []; d.sources[0].peaks = Array.from({ length: 274 }, (_, i) => (i % 60 < 35 ? 0.4 : 0.002));
  const r = E.autoEdit(d).doc; assert.ok(r.clips.length >= 4); assert.ok(E.duration(r) < 24);
  const two = make(); two.sources.push({ ...two.sources[0], id: 's2' }); two.clips.push({ id: 'c1', src: 's2', a: 0, b: take.dur });
  two.words.push(...two.words.filter((w) => !/^Um/.test(w.text)).map((w) => ({ ...w, id: `x${w.id}`, src: 's2' })));
  assert.deepEqual([...new Set(E.autoEdit(two).doc.clips.map((c) => c.src))], ['s2']);
});

test('auto edit: freeOnly never reaches for paid items', () => {
  const free = (id: string) => E.SOUNDS.find((s) => s.id === id)?.free;
  for (const l of E.LOOKS) for (const end of ['', 'Save', 'link']) {
    const d = E.applyLook(make(), l.id); if (end) { const w = d.words.find((x) => x.text === 'Try')!; w.text = end; }
    const r = E.autoEdit(d, { look: l.id, freeOnly: true }).doc; assert.ok(E.LOOKS.find((x) => x.id === r.style.look)!.free, l.id); assert.ok(r.fx.length > 2);
    for (const f of r.fx) assert.ok(E.fxById(f.kind)!.free, `${l.id}: ${f.kind}`); for (const x of r.sfx) assert.ok(free(x.sound), x.sound); assert.ok(r.style.music === 'none' || free(r.style.music), r.style.music);
  }
});

test('confetti stays off the face', () => {
  const at: [number, number][] = []; let pos: [number, number] = [0, 0], a = 1; const c = new Proxy({ get globalAlpha() { return a; }, set globalAlpha(v) { a = v; }, save() { a = 1; }, translate(x: number, y: number) { pos = [x, y]; }, fillRect() { if (a > 0) at.push(pos); }, fill() { if (a > 0) at.push(pos); } } as Record<string, unknown>, { get: (o, k) => (k in o ? o[k as string] : () => {}), set: (o, k, v) => { o[k as string] = v; return true; } });
  const def = E.fxById('confetti')!, W = 1080, H = 1920, head = { x: 0.5, y: 0.4, w: 0.4, top: 0.16 };
  for (let t = 0.1; t < 2.9; t += 0.1) def.draw!({ c, W, H, p: {}, k: t / 3, t, dur: 3, io: 1, head, accent: '#FFB000', ink: '#0B1526', font: 'x', handle: '' } as never);
  assert.ok(at.length > 500); for (const [x, y] of at) assert.ok(Math.hypot((x - 540) / (0.4 * 1080 * 0.6), (y - 768) / (0.4 * 1080 * 0.88)) > 1, `${x},${y}`);
});

test('every op works and never changes its input', () => {
  const base = make(), snap = JSON.stringify(base), D = E.duration;
  assert.ok(D(ok(base, { op: 'cut_pauses', gap: 0.3 }).doc) < 20);
  assert.ok(!/Um/.test(text(ok(base, { op: 'remove_fillers' }).doc)));
  assert.equal(text(ok(base, { op: 'remove_restarts' }).doc).match(/Two,/g)?.length, 1);
  const cut = ok(base, { op: 'remove_words', ids: ['w0', 'w1'] }).doc; assert.ok(text(cut).startsWith('Three'));
  near(D(ok(cut, { op: 'restore_all' }).doc), take.dur);
  near(D(ok(base, { op: 'cut_range', from: 2, to: 5 }).doc), take.dur - 3, 0.001);
  const sp = ok(base, { op: 'split', at: 10 }).doc; assert.equal(sp.clips.length, 2);
  assert.equal(ok(sp, { op: 'move_clip', id: sp.clips[1].id, to: 0 }).doc.clips[0].id, sp.clips[1].id);
  near(D(ok(base, { op: 'trim_clip', id: 'c0', a: 1, b: 6 }).doc), 5);
  assert.equal(ok(base, { op: 'set_word', id: 'w0', text: 'Right,' }).doc.words[0].text, 'Right,');
  assert.equal(ok(base, { op: 'highlight', ids: ['w3'], on: true }).doc.words[3].hl, true);
  assert.equal(ok(base, { op: 'captions', patch: { size: 9, style: 'bounce' } }).doc.style.caption.size, 2.2);
  assert.equal(ok(base, { op: 'style', patch: { grade: 'warm' } }).doc.style.grade, 'warm');
  assert.equal(ok(base, { op: 'look', id: 'loud' }).doc.style.look, 'loud');
  const f = ok(base, { op: 'add_effect', kind: 'tick-list', word: 'w5', params: { items: 'a|b' } }).doc; assert.equal(f.fx[0].t, base.words[5].a); assert.equal(f.fx[0].p.items, 'a|b');
  const g = ok(f, { op: 'update_effect', id: f.fx[0].id, at: 1, dur: 2, params: { title: 'T' } }).doc; near(g.fx[0].t, 1); assert.equal(g.fx[0].p.title, 'T'); assert.equal(g.fx[0].p.items, 'a|b');
  assert.equal(ok(f, { op: 'remove_effect', id: f.fx[0].id }).doc.fx.length, 0); assert.equal(ok(f, { op: 'clear_effects' }).doc.fx.length, 0);
  const s = ok(base, { op: 'add_sound', sound: 'pop', at: 3 }).doc; assert.equal(s.sfx.length, 1); assert.equal(ok(s, { op: 'remove_sound', id: s.sfx[0].id }).doc.sfx.length, 0);
  assert.equal(ok(base, { op: 'music', id: 'porch', gain: 0.2 }).doc.style.music, 'porch'); assert.equal(ok(base, { op: 'aspect', value: '1:1' }).doc.aspect, '1:1');
  assert.equal(ok(base, { op: 'title', value: 'New' }).doc.title, 'New'); assert.ok(ok(base, { op: 'auto_edit', look: 'cobalt' }).doc.fx.length > 3);
  assert.equal(JSON.stringify(base), snap, 'input changed');
  const bad = E.applyOps(base, [{ op: 'add_effect', kind: 'nope' }, { op: 'remove_effect', id: 'x' }, { op: 'look', id: 'x' }, { op: 'music', id: 'x' }, { op: 'zzz' } as unknown as Op, { op: 'cut_range', from: 0, to: 999 }]);
  assert.equal(bad.errors.length, 6); near(D(bad.doc), take.dur);
  assert.equal(E.applyOps(base, [{ op: 'add_effect', kind: 'step-badge', params: { n: 500, zip: 1 } }]).doc.fx[0].p.n, 99);
});

test('op schema converts to JSON schema', () => { const s = E.opsJsonSchema() as { type: string; items: { anyOf?: unknown[]; oneOf?: unknown[] } }; assert.equal(s.type, 'array'); assert.equal((s.items.anyOf ?? s.items.oneOf)?.length, 24); JSON.stringify(s); });

test('plain phrases', () => {
  const d = make(); d.words.push({ id: 'st', src: 's', a: 26, b: 26.4, text: "it's" }); const op = (s: string) => E.parseCommand(d, s)?.ops[0] as Record<string, any> | undefined;
  const cases: [string, string][] = [['cut the pauses', 'cut_pauses'], ['Remove the ums', 'remove_fillers'], ['captions bigger', 'captions'], ['captions lower', 'captions'], ['turn the captions off', 'captions'], ["zoom in on 'style'", 'add_effect'], ['put the word FASTER behind me when I say "style"', 'add_effect'], ['add a checklist: a, b, c', 'add_effect'], ['make it warm', 'style'], ['use the loud look', 'look'], ['no music', 'music'], ['add music', 'music'], ['make it square', 'aspect'], ['edit it for me', 'auto_edit'], ['undo effects', 'clear_effects'], ['add confetti at 0:05', 'add_effect'], ['add a headline: Try this', 'add_effect'], ['cut "Okay so"', 'remove_words']];
  for (const [s, k] of cases) { const r = E.parseCommand(d, s); assert.equal(r?.ops[0]?.op, k, s); assert.deepEqual(E.applyOps(d, r!.ops).errors, [], s); }
  assert.equal(op('captions yellow')!.patch.color, '#FFD400'); assert.ok(op('captions smaller')!.patch.size < 1); assert.ok(op('captions higher')!.patch.y < 0.74); assert.equal(op('captions off')!.patch.on, false);
  const w = op('put the word FASTER behind me when I say "style"')!; assert.equal(w.kind, 'back-word'); assert.equal(w.params.text, 'FASTER'); assert.equal(d.words.find((x) => x.id === w.word)?.text, 'style');
  assert.equal(op('add a checklist: a, b, c')!.params.items, 'a|b|c'); assert.equal(op('add confetti at 0:05')!.at, 5); assert.equal(op('add a headline: Try this')!.params.text, 'Try this');
  for (const s of ['', 'what do you think of the pacing?', "don't cut the pauses", 'make it feel like my last one but sadder']) assert.equal(E.parseCommand(d, s), null, s);
  assert.ok(E.describeDoc(d).includes('w5@'));
});

test('every sound is finite, audible and within range', () => {
  assert.equal(E.SOUNDS.filter((s) => s.kind === 'bed').length, 6); assert.ok(E.SOUNDS.length >= 28);
  for (const s of E.SOUNDS) { const x = E.renderSound(s.id, 24000); let pk = 0, sum = 0; for (const v of x) { assert.ok(Number.isFinite(v), s.id); pk = Math.max(pk, Math.abs(v)); sum += v * v; } assert.ok(pk <= 1 && pk > 0.3, `${s.id} peak ${pk}`); assert.ok(Math.sqrt(sum / x.length) > 0.01, `${s.id} is silent`); if (s.kind === 'bed') assert.ok(x.length / 24000 >= 8 && x.length / 24000 <= 16.1, `${s.id} length`); }
});

test('mixdown: right length, in range, music drops under speech', () => {
  const sr = 24000, d = ok(make(), { op: 'auto_edit' }, { op: 'music', id: 'dawn', gain: 0.5 }).doc; const v = new Map([['s', { sr: 16000, data: Float32Array.from({ length: take.dur * 16000 }, (_, i) => Math.sin(i / 12) * 0.9) }]]);
  const m = E.mixdown(d, v, sr); assert.equal(m.l.length, Math.round(E.duration(d) * sr)); assert.equal(m.r.length, m.l.length); for (const x of m.l) assert.ok(Number.isFinite(x) && Math.abs(x) <= 1);
  const quiet = make(); quiet.style.music = 'dawn'; quiet.style.musicGain = 1; const q = E.mixdown(quiet, new Map(), sr).l, rms = (a: number, b: number) => { let s = 0; for (let i = a * sr | 0; i < (b * sr | 0); i++) s += q[i] ** 2; return Math.sqrt(s / ((b - a) * sr)); };
  assert.ok(rms(3, 5) < rms(1.6, 2.4), 'music is not lower under speech');
});

test('catalogue is complete', () => {
  const ids = E.EFFECTS.map((f) => f.id); assert.equal(new Set(ids).size, ids.length); const free = E.EFFECTS.filter((f) => f.free).length; assert.ok(free >= 12 && free <= 16, `free ${free}`);
  for (const f of E.EFFECTS) { assert.ok(E.MOMENTS.includes(f.moment), f.id); assert.ok(f.draw || f.camera, f.id); if (f.sound) assert.ok(E.SOUNDS.some((s) => s.id === f.sound), `${f.id}: ${f.sound}`); }
  for (const m of E.MOMENTS) assert.ok(E.EFFECTS.some((f) => f.moment === m), m);
  for (const l of E.LOOKS) { assert.ok(E.CAPTIONS.some((c) => c.id === l.style.caption?.style), l.id); for (const p of l.prefer ?? []) assert.ok(E.fxById(p), `${l.id}: ${p}`); assert.ok(l.style.music === 'none' || E.SOUNDS.some((s) => s.id === l.style.music), l.id); }
  assert.equal(E.LOOKS.length, 14); assert.equal(E.LOOKS.filter((l) => l.free).length, 6);
});
