import { z } from 'zod';
import type { Doc } from './types';
import { cutRange, duration, keptWords, splitAt, clipsFromWords, isFiller, findRestarts, speechRegions, anchor, toTimeline } from './timeline';
import { uid } from './types';
import { EFFECTS, defaults, fxById, type FxDef } from './effects';
import { CAPTIONS } from './captions';
import { FONT_LIST, clamp } from './draw';
import { SOUNDS } from './sound';
import { LOOKS, applyLook } from './looks';
import { autoEdit } from './auto';
import type { Param } from './types';

const param = z.union([z.string(), z.number(), z.boolean()]);
const params = z.record(z.string(), param);
const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/);
const o = <K extends string, S extends z.ZodRawShape>(op: K, shape: S) => z.object({ op: z.literal(op), ...shape });
export const GRADES = ['none', 'warm', 'cool', 'punch', 'mono', 'film', 'dusk'] as const;

/** Every edit Suku can make. Times are seconds on the finished timeline. */
export const OpSchema = z.discriminatedUnion('op', [
  o('cut_pauses', { gap: z.number().optional().describe('longest silence to keep, seconds') }),
  o('remove_fillers', {}), o('remove_restarts', {}), o('restore_all', {}), o('clear_effects', {}),
  o('remove_words', { ids: z.array(z.string()) }),
  o('cut_range', { from: z.number(), to: z.number() }),
  o('split', { at: z.number() }),
  o('move_clip', { id: z.string(), to: z.number().describe('new position, 0 is first') }),
  o('trim_clip', { id: z.string(), a: z.number().optional().describe('new in point, source seconds'), b: z.number().optional().describe('new out point, source seconds') }),
  o('set_word', { id: z.string(), text: z.string() }),
  o('highlight', { ids: z.array(z.string()), on: z.boolean() }),
  o('captions', { patch: z.object({ on: z.boolean(), style: z.string(), y: z.number(), size: z.number(), color: hex, accent: hex, upper: z.boolean(), perLine: z.number() }).partial() }),
  o('style', { patch: z.object({ grade: z.enum(GRADES), gradeAmount: z.number(), sounds: z.boolean(), gap: z.number(), accent: hex, ink: hex, font: z.string() }).partial() }),
  o('look', { id: z.string() }),
  o('add_effect', { kind: z.string(), at: z.number().optional(), word: z.string().optional().describe('id of the word it lands on; wins over at'), dur: z.number().optional(), params: params.optional() }),
  o('update_effect', { id: z.string(), at: z.number().optional(), dur: z.number().optional(), params: params.optional() }),
  o('remove_effect', { id: z.string() }),
  o('add_sound', { sound: z.string(), at: z.number().optional(), word: z.string().optional(), gain: z.number().optional() }),
  o('remove_sound', { id: z.string() }),
  o('music', { id: z.string().describe('a music id, or none'), gain: z.number().optional() }),
  o('aspect', { value: z.enum(['9:16', '4:5', '1:1', '16:9']) }),
  o('title', { value: z.string() }),
  o('auto_edit', { look: z.string().optional() }),
]);
export type Op = z.infer<typeof OpSchema>;

/** JSON schema of an ARRAY of ops: { type: 'array', items: { anyOf: [...] } }. */
export function opsJsonSchema(): object {
  const { $schema: _, ...s } = z.toJSONSchema(z.array(OpSchema)) as Record<string, unknown>;
  return s;
}

const n1 = (x: number) => String(Math.round(x * 10) / 10);
const plural = (n: number, s: string) => `${n} ${s}${n === 1 ? '' : 's'}`;

/** Keep only known keys, in range. Unknown keys and bad values are reported. */
function cleanParams(def: FxDef, p: Record<string, Param> | undefined, d: Doc, errors: string[]) {
  const out: Record<string, Param> = {};
  for (const [k, v] of Object.entries(p ?? {})) {
    const q = def.params.find((x) => x.key === k);
    if (!q) { errors.push(`${def.name} has no setting called "${k}".`); continue; }
    if (q.type === 'number') { const n = Number(v); if (!Number.isFinite(n)) errors.push(`"${k}" needs a number.`); else out[k] = clamp(n, q.min ?? -1e9, q.max ?? 1e9); }
    else if (q.type === 'select') { if (q.options?.includes(String(v))) out[k] = String(v); else errors.push(`"${k}" can be ${q.options?.join(', ')}.`); }
    else if (q.type === 'color') { if (v === '' || /^#[0-9a-f]{6}$/i.test(String(v))) out[k] = String(v); else errors.push(`"${k}" needs a colour like #FFB000.`); }
    else if (q.type === 'source') { if (v === '' || d.sources.some((s) => s.id === v)) out[k] = String(v); else errors.push(`There is no upload with id "${v}".`); }
    else out[k] = String(v).slice(0, 600);
  }
  return out;
}

export function applyOps(input: Doc, ops: Op[]): { doc: Doc; log: string[]; errors: string[] } {
  let d: Doc = structuredClone(input);
  const log: string[] = [], errors: string[] = [];
  const say = (s: string) => log.push(s);
  /** Swap in new clips and describe the time saved; refuses to empty the video. */
  const cut = (clips: Doc['clips'], what: string) => {
    if (!clips.length) { errors.push('That would remove the whole video, so nothing was cut.'); return; }
    const before = duration(d); d.clips = clips; const saved = before - duration(d);
    say(saved > 0.05 ? `${what}, ${n1(saved)} seconds` : `${what}: nothing to cut`);
  };
  /** Where to put something: a word id, a time, or the start. */
  const place = (at: number | undefined, word: string | undefined) => {
    if (word) { const w = d.words.find((x) => x.id === word); if (!w) { errors.push(`There is no word with id "${word}".`); return null; } return { src: w.src, t: w.a }; }
    return anchor(d, clamp(at ?? 0, 0, Math.max(0, duration(d) - 0.05)));
  };
  const run = (op: Op) => {
    switch (op.op) {
      case 'cut_pauses': {
        const gap = clamp(op.gap ?? d.style.gap, 0.1, 3); d.style.gap = gap;
        const kept = new Set(keptWords(d).map((w) => w.id));
        const clips = clipsFromWords(d, (w) => kept.has(w.id), gap).flatMap((c) => {
          if (d.words.some((w) => w.src === c.src)) return [c];
          const s = d.sources.find((x) => x.id === c.src); if (!s?.peaks?.length) return [c];
          return speechRegions(s.peaks, s.dur, gap).map(([a, b]) => ({ id: uid(), src: c.src, a: Math.max(a, c.a), b: Math.min(b, c.b) })).filter((x) => x.b - x.a > 0.1);
        });
        const n = Math.max(0, clips.length - d.clips.length); cut(clips, `Cut ${plural(n, 'pause')}`); break;
      }
      case 'remove_fillers': case 'remove_restarts': case 'remove_words': {
        const kept = keptWords(d), k = new Set(kept.map((w) => w.id));
        const drop = op.op === 'remove_fillers' ? new Set(kept.filter((w) => isFiller(w.text)).map((w) => w.id)) : op.op === 'remove_restarts' ? findRestarts(kept) : new Set(op.ids);
        if (op.op === 'remove_words') for (const id of drop) if (!k.has(id)) { errors.push(`There is no word with id "${id}" in the video.`); drop.delete(id); }
        if (!drop.size) { if (op.op !== 'remove_words') say(op.op === 'remove_fillers' ? 'No filler words found' : 'No repeated starts found'); break; }
        cut(clipsFromWords(d, (w) => k.has(w.id) && !drop.has(w.id), 1e9), op.op === 'remove_fillers' ? `Removed ${plural(drop.size, 'filler word')}` : op.op === 'remove_restarts' ? `Removed ${plural(drop.size, 'word')} from repeated starts` : `Removed ${plural(drop.size, 'word')}`);
        break;
      }
      case 'restore_all': d.clips = d.sources.filter((s) => s.kind === 'video' && (d.clips.some((c) => c.src === s.id) || d.words.some((w) => w.src === s.id))).map((s) => ({ id: uid(), src: s.id, a: 0, b: s.dur })); say('Put back everything that was cut'); break;
      case 'cut_range': { const a = clamp(Math.min(op.from, op.to), 0, duration(d)), b = clamp(Math.max(op.from, op.to), 0, duration(d)); if (b - a < 0.02) errors.push('That stretch is empty.'); else cut(cutRange(d, a, b), `Cut ${n1(a)} to ${n1(b)}`); break; }
      case 'split': { const c = splitAt(d, op.at); if (c === d.clips) errors.push('Too close to a cut to split there.'); else { d.clips = c; say(`Split at ${n1(op.at)} seconds`); } break; }
      case 'move_clip': { const i = d.clips.findIndex((c) => c.id === op.id); if (i < 0) { errors.push(`There is no clip with id "${op.id}".`); break; } const [c] = d.clips.splice(i, 1); const to = clamp(Math.round(op.to), 0, d.clips.length); d.clips.splice(to, 0, c); say(`Moved clip ${i + 1} to position ${to + 1}`); break; }
      case 'trim_clip': { const c = d.clips.find((x) => x.id === op.id); if (!c) { errors.push(`There is no clip with id "${op.id}".`); break; } const end = d.sources.find((s) => s.id === c.src)?.dur ?? c.b; const a = clamp(op.a ?? c.a, 0, end), b = clamp(op.b ?? c.b, 0, end); if (b - a < 0.08) errors.push('A clip has to be at least 0.08 seconds long.'); else { c.a = a; c.b = b; say(`Trimmed a clip to ${n1(b - a)} seconds`); } break; }
      case 'set_word': { const w = d.words.find((x) => x.id === op.id); if (!w) errors.push(`There is no word with id "${op.id}".`); else if (!op.text.trim()) errors.push('A word cannot be empty; remove it instead.'); else { say(`Changed "${w.text}" to "${op.text.trim()}"`); w.text = op.text.trim(); } break; }
      case 'highlight': { let n = 0; for (const id of op.ids) { const w = d.words.find((x) => x.id === id); if (w) { w.hl = op.on; n++; } else errors.push(`There is no word with id "${id}".`); } if (n) say(`${op.on ? 'Highlighted' : 'Cleared the highlight on'} ${plural(n, 'word')}`); break; }
      case 'captions': {
        const q = { ...op.patch }; if (q.style && !CAPTIONS.some((c) => c.id === q.style)) { errors.push(`There is no caption style called "${q.style}".`); delete q.style; }
        if (q.y !== undefined) q.y = clamp(q.y, 0.08, 0.93); if (q.size !== undefined) q.size = clamp(q.size, 0.4, 2.2); if (q.perLine !== undefined) q.perLine = clamp(Math.round(q.perLine), 1, 8);
        for (const k of Object.keys(q) as (keyof typeof q)[]) if (q[k] === undefined) delete q[k];
        if (Object.keys(q).length) { Object.assign(d.style.caption, q); say(q.on === false ? 'Captions are off' : 'Updated the captions'); } break;
      }
      case 'style': {
        const q = { ...op.patch }; if (q.font && !FONT_LIST.includes(q.font)) { errors.push(`The font "${q.font}" is not available.`); delete q.font; }
        if (q.gradeAmount !== undefined) q.gradeAmount = clamp(q.gradeAmount); if (q.gap !== undefined) q.gap = clamp(q.gap, 0.1, 3);
        for (const k of Object.keys(q) as (keyof typeof q)[]) if (q[k] === undefined) delete q[k];
        if (Object.keys(q).length) { Object.assign(d.style, q); say('Updated the style'); } break;
      }
      case 'look': { const l = LOOKS.find((x) => x.id === op.id); if (!l) errors.push(`There is no look called "${op.id}".`); else { d = applyLook(d, l.id); say(`Switched to the ${l.name} look`); } break; }
      case 'add_effect': {
        const def = fxById(op.kind); if (!def) { errors.push(`There is no effect called "${op.kind}".`); break; }
        const at = place(op.at, op.word); if (!at) break;
        d.fx.push({ id: uid(), kind: def.id, ...at, dur: clamp(op.dur ?? def.dur, 0.2, 60), p: { ...defaults(def), ...cleanParams(def, op.params, d, errors) } }); say(`Added ${def.name}`); break;
      }
      case 'update_effect': {
        const f = d.fx.find((x) => x.id === op.id), def = f && fxById(f.kind); if (!f || !def) { errors.push(`There is no effect with id "${op.id}".`); break; }
        if (op.at !== undefined) Object.assign(f, place(op.at, undefined)); if (op.dur !== undefined) f.dur = clamp(op.dur, 0.2, 60);
        Object.assign(f.p, cleanParams(def, op.params, d, errors)); say(`Updated ${def.name}`); break;
      }
      case 'remove_effect': { const f = d.fx.find((x) => x.id === op.id); if (!f) errors.push(`There is no effect with id "${op.id}".`); else { d.fx = d.fx.filter((x) => x !== f); say(`Removed ${fxById(f.kind)?.name ?? 'an effect'}`); } break; }
      case 'clear_effects': say(`Removed ${plural(d.fx.length, 'effect')}`); d.fx = []; break;
      case 'add_sound': { const s = SOUNDS.find((x) => x.id === op.sound && x.kind === 'hit'); if (!s) { errors.push(`There is no sound called "${op.sound}".`); break; } const at = place(op.at, op.word); if (at) { d.sfx.push({ id: uid(), sound: s.id, ...at, gain: clamp(op.gain ?? 0.6) }); say(`Added the ${s.name} sound`); } break; }
      case 'remove_sound': { const n = d.sfx.length; d.sfx = d.sfx.filter((x) => x.id !== op.id); if (d.sfx.length === n) errors.push(`There is no sound with id "${op.id}".`); else say('Removed a sound'); break; }
      case 'music': { const s = SOUNDS.find((x) => x.id === op.id && x.kind === 'bed'); if (!s && op.id !== 'none') { errors.push(`There is no music called "${op.id}".`); break; } d.style.music = op.id; if (op.gain !== undefined) d.style.musicGain = clamp(op.gain); say(s ? `Music set to ${s.name}` : 'Music is off'); break; }
      case 'aspect': d.aspect = op.value; say(`Frame set to ${op.value}`); break;
      case 'title': d.title = op.value.trim().slice(0, 120) || d.title; say('Renamed the video'); break;
      case 'auto_edit': { if (op.look && !LOOKS.some((l) => l.id === op.look)) errors.push(`There is no look called "${op.look}".`); const r = autoEdit(d, { look: LOOKS.some((l) => l.id === op.look) ? op.look : undefined }); d = r.doc; log.push(...r.log); break; }
    }
  };
  for (const raw of ops ?? []) {
    const r = OpSchema.safeParse(raw);
    if (!r.success) { errors.push(`Could not read the "${(raw as { op?: string })?.op ?? '?'}" change: ${r.error.issues[0]?.path.join('.') || 'op'} ${r.error.issues[0]?.message ?? ''}`.trim()); continue; }
    try { run(r.data); } catch (e) { errors.push(`"${r.data.op}" did not work: ${(e as Error).message}`); }
  }
  return { doc: d, log, errors };
}

/* ---------- plain-English commands, no server needed ---------- */
const COLORS: Record<string, string> = { yellow: '#FFD400', mango: '#FFB000', orange: '#FF7A1A', red: '#E5322D', pink: '#FF5C9E', blue: '#1F4BFF', cobalt: '#1F4BFF', 'light blue': '#5CC8FF', green: '#23B26D', lime: '#C4F042', teal: '#12A594', white: '#FFFFFF', black: '#0B1526' };
const colour = (s: string) => /#[0-9a-f]{6}\b/i.exec(s)?.[0] ?? COLORS[Object.keys(COLORS).sort((a, b) => b.length - a.length).find((k) => new RegExp(`\\b${k}\\b`, 'i').test(s)) ?? ''];
const plain = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}% ]/gu, '').trim();

/** First kept word where a spoken phrase starts. */
function findSaid(d: Doc, phrase: string) {
  const q = plain(phrase).split(/\s+/).filter(Boolean), ws = keptWords(d);
  if (!q.length) return null;
  return ws.find((_, i) => q.every((x, j) => ws[i + j] && plain(ws[i + j].text) === x)) ?? null;
}
const quoted = (s: string) => /["“'‘]([^"”'’]+(?:['’][a-z]+[^"”'’]*)?)["”'’]/i.exec(s)?.[1];

/** Reads everyday instructions. Null when it isn't sure, so a smarter helper can take over. */
export function parseCommand(doc: Doc, input: string): { ops: Op[]; reply: string } | null {
  const raw = input.trim(), s = raw.toLowerCase().replace(/[.!]+$/, '').replace(/^(please|can you|could you|now|ok|okay)[, ]+/g, '').trim();
  if (!s || s.length > 300) return null;
  const has = (r: RegExp) => r.test(s);
  const negated = has(/\b(don'?t|do not|never|without)\b/);
  const ok = (reply: string, ...ops: Op[]) => ({ ops, reply });

  // things tied to a spoken word: "... when I say X", "on 'X'", "at 0:12", "at 5 seconds"
  const m = /\b(?:when|where|as|after|once|while)\s+i\s+say\s+(.+)$/i.exec(raw) ?? /\b(?:on|at|over)\s+(?:the\s+word\s+)?(["“'‘].+["”'’])\s*[.!]?$/i.exec(raw);
  const said = m ? (quoted(m[1]) ?? m[1].replace(/[.!"“”]/g, '')) : null;
  const clock = /\bat\s+(?:(\d+):(\d\d)|(\d+(?:\.\d+)?)\s*(?:s|sec|secs|seconds?)?)\s*$/.exec(s);
  const when = (): { word?: string; at?: number } | null => {
    if (said) { const w = findSaid(doc, said); return w ? { word: w.id } : null; }
    if (clock) return { at: clock[1] ? +clock[1] * 60 + +clock[2] : +clock[3] };
    return {};
  };
  const missing = () => ({ ops: [] as Op[], reply: `I could not find "${said}" in the video. Check the transcript for how it is spelled there.` });

  if (negated && !has(/^without (music|captions|sounds?)$/)) return null;
  if (has(/^(edit|do|make|cut|finish) (it|this|the (video|whole thing)|everything)( all)?( for me)?$|^(auto ?edit|edit for me|first draft|make a first draft)$/)) return ok('Done. Here is a first draft; change anything you like.', { op: 'auto_edit' });

  const ops: Op[] = [], bits: string[] = [];
  const cleanUp = (re: RegExp) => has(new RegExp(`\\b(cut|remove|delete|drop|trim|take out|get rid of|clean up|tighten|lose|strip)\\b.*${re.source}`));
  if (cleanUp(/\b(pauses?|silences?|gaps?|dead air|quiet (bits|parts))\b/)) { ops.push({ op: 'cut_pauses' }); bits.push('cut the pauses'); }
  if (cleanUp(/\b(u+[mh]+s?|er+m*s|filler( word)?s?)\b/)) { ops.push({ op: 'remove_fillers' }); bits.push('took out the filler words'); }
  if (cleanUp(/\b(restarts?|repeats?|repeated|false starts?|mistakes|retakes?|stumbles)\b/)) { ops.push({ op: 'remove_restarts' }); bits.push('took out the repeated starts'); }
  if (ops.length) return ok(`Done: ${bits.join(', ')}.`, ...ops);

  if (has(/^(undo|remove|clear|delete|no|take off|take out|get rid of)( all)?( the| my)? effects$/)) return ok('Removed all the effects.', { op: 'clear_effects' });
  if (has(/^(restore|bring back|put back|undo)( all| everything)?( the)?( cuts| words| footage)?$/) && has(/restore|back|cuts/)) return ok('Put back everything that was cut.', { op: 'restore_all' });

  // captions
  if (has(/\b(captions?|subtitles?|subs)\b/) && !said) {
    const cs = doc.style.caption, q: Extract<Op, { op: 'captions' }>['patch'] = {}, step = has(/\b(much|a lot|way)\b/) ? 2 : 1;
    if (has(/\b(off|hide|remove|no|delete|without)\b/)) q.on = false; else if (has(/\b(on|show|add|turn on)\b/)) q.on = true;
    if (has(/\b(bigger|larger|big|increase)\b/)) q.size = clamp(cs.size * 1.2 ** step, 0.4, 2.2); if (has(/\b(smaller|small|reduce)\b/)) q.size = clamp(cs.size / 1.2 ** step, 0.4, 2.2);
    if (has(/\b(higher|up|raise)\b/)) q.y = clamp(cs.y - 0.08 * step, 0.08, 0.93); if (has(/\b(lower|down)\b/) && !has(/lower ?case/)) q.y = clamp(cs.y + 0.08 * step, 0.08, 0.93);
    if (has(/\b(middle|centre|center)\b/)) q.y = 0.56; if (has(/\btop\b/)) q.y = 0.1; if (has(/\bbottom\b/)) q.y = 0.84;
    if (has(/\b(upper ?case|all caps|capitals|caps)\b/)) q.upper = true; if (has(/\b(lower ?case|no caps|sentence case)\b/)) q.upper = false;
    const col = colour(s); if (col) { if (has(/\b(highlight|key word|accent)/)) q.accent = col; else q.color = col; }
    const n = /\b(one|two|three|four|five|\d) words?\b/.exec(s); if (n) q.perLine = clamp(+n[1] || ['one', 'two', 'three', 'four', 'five'].indexOf(n[1]) + 1, 1, 8);
    const st = CAPTIONS.find((c) => new RegExp(`\\b(${c.id}|${c.name.toLowerCase()})\\b`).test(s)); if (st) q.style = st.id;
    if (Object.keys(q).length) return ok(q.on === false ? 'Captions are off.' : 'Captions updated.', { op: 'captions', patch: q });
    return null;
  }

  // frame, music, sounds, colour, look
  if (has(/^(make|set|turn|change|switch|crop|use|export)?\b.*\b(square|1:1|vertical|portrait|9:16|horizontal|landscape|wide(screen)?|16:9|4:5)\b/) && s.split(' ').length <= 9 && !said) {
    const v = has(/square|1:1/) ? '1:1' : has(/4:5/) ? '4:5' : has(/horizontal|landscape|wide|16:9/) ? '16:9' : '9:16';
    return ok(`The frame is now ${v}.`, { op: 'aspect', value: v });
  }
  if (has(/\bmusic\b/)) {
    if (has(/\b(no|remove|off|stop|delete|without|mute|kill)\b/)) return ok('Music is off.', { op: 'music', id: 'none' });
    const cur = doc.style.music, g = doc.style.musicGain, beds = SOUNDS.filter((x) => x.kind === 'bed');
    if (has(/\b(quieter|softer|lower|down)\b/)) return cur === 'none' ? null : ok('Turned the music down.', { op: 'music', id: cur, gain: clamp(g * 0.65) });
    if (has(/\b(louder|up|higher)\b/)) return cur === 'none' ? null : ok('Turned the music up.', { op: 'music', id: cur, gain: clamp(g * 1.4) });
    const b = beds.find((x) => s.includes(x.id) || s.includes(x.name.toLowerCase())) ?? (has(/\b(change|different|another|other|new)\b/) ? beds[(beds.findIndex((x) => x.id === cur) + 1) % beds.length] : has(/\b(add|put|play|use|with|some)\b/) ? (beds.find((x) => x.id === cur) ?? beds[0]) : undefined);
    return b ? ok(`Music set to ${b.name}. It drops under your voice.`, { op: 'music', id: b.id }) : null;
  }
  if (has(/^(no|remove|turn off|mute|without)( the| all)? sounds?( effects)?$/)) return ok('Sound effects are off.', { op: 'style', patch: { sounds: false } });
  if (has(/^(add|turn on|use)( the| some)? sounds?( effects)?$/)) return ok('Sound effects are on.', { op: 'style', patch: { sounds: true } });
  const look = LOOKS.find((l) => new RegExp(`\\b(${l.id}|${l.name.toLowerCase()})\\b`).test(s));
  if (look && has(/\b(look|style)\b/)) return ok(`Switched to the ${look.name} look.`, { op: 'look', id: look.id });
  if (has(/^(make|give|turn|grade|set|look|a )/) && s.split(' ').length <= 8 && !said) {
    const g = has(/\bwarm(er)?\b/) ? 'warm' : has(/\b(cool(er)?|cold(er)?)\b/) ? 'cool' : has(/\b(black and white|b&w|mono|monochrome|grey|gray)\b/) ? 'mono' : has(/\b(punchy|punchier|contrast|vivid)\b/) ? 'punch' : has(/\b(film|filmic|cinematic)\b/) ? 'film' : has(/\b(dark(er)?|moody|dusk|night)\b/) ? 'dusk' : has(/\b(natural|no grade|original colou?rs?)\b/) ? 'none' : null;
    if (g) return ok(g === 'none' ? 'Back to the original colours.' : `Colour set to ${g}.`, { op: 'style', patch: { grade: g } });
    const col = colour(s); if (col && has(/\b(accent|brand|colou?r)\b/)) return ok('Brand colour updated.', { op: 'style', patch: { accent: col } }, { op: 'captions', patch: { accent: col } });
  }

  // words
  let r = /^(?:cut|remove|delete|take out)\s+(?:the\s+)?(?:words?\s+|part where i say\s+)?["“'‘](.+)["”'’]$/i.exec(raw.replace(/[.!]+$/, ''));
  if (r) { const w = findSaid(doc, r[1]); if (!w) return ok(`I could not find "${r[1]}" in the video.`); const all = keptWords(doc), i = all.findIndex((x) => x.id === w.id); return ok(`Cut "${r[1]}".`, { op: 'remove_words', ids: all.slice(i, i + plain(r[1]).split(/\s+/).length).map((x) => x.id) }); }
  r = /^highlight\s+(?:the\s+)?(?:words?\s+)?["“'‘]?(.+?)["”'’]?$/i.exec(raw.replace(/[.!]+$/, ''));
  if (r) { const w = findSaid(doc, r[1]); return w ? ok(`Highlighted "${r[1]}".`, { op: 'highlight', ids: [w.id], on: true }) : null; }
  r = /^cut (?:from )?(\d+(?:\.\d+)?)\s*s?(?:ec(?:ond)?s?)? (?:to|-|until) (\d+(?:\.\d+)?)/i.exec(s);
  if (r) return ok(`Cut ${r[1]} to ${r[2]} seconds.`, { op: 'cut_range', from: +r[1], to: +r[2] });

  // effects
  const fx = (kind: string, reply: string, p?: Record<string, Param>) => { const w = when(); return w ? ok(reply, { op: 'add_effect', kind, ...w, ...(p ? { params: p } : {}) }) : missing(); };
  const body = m ? raw.slice(0, m.index).trim() : raw;
  r = /\b(?:put|add|show|place)\s+(?:the\s+)?(?:big\s+|giant\s+)?(?:words?\s+)?["“'‘]?(.+?)["”'’]?\s+behind(?:\s+(?:me|my head|us|them|him|her))?/i.exec(body);
  if (r) return fx('back-word', `Put ${r[1]} behind you.`, { text: r[1].toUpperCase() });
  r = /\b(?:check ?list|list|to-?do list)\b(?:\s+(?:of|with|saying))?\s*[:\-]?\s*(.+)$/i.exec(body);
  if (r && has(/\b(add|put|show|make)\b/)) { const items = r[1].split(/\s*(?:,|;|\||\band\b)\s*/i).filter(Boolean); if (items.length > 1) return fx('tick-list', `Added a checklist with ${items.length} items.`, { items: items.join('|') }); }
  if (has(/^(zoom|punch|push)( in| into)?\b/) && !has(/\bout\b/) && (said || clock || s.split(' ').length <= 3)) return fx(has(/\bslow(ly)?\b/) ? 'slow-push' : 'punch-in', said ? `Zooms in on "${said}".` : 'Added a zoom.');
  if (has(/^(zoom|pull) (out|back)\b/)) return fx('pull-back', 'Added a pull back.');
  const act = /^(?:add|put|show|use|drop|insert)\s+(?:an?\s+|the\s+|some\s+)?(.+)$/i.exec(body);
  if (act) {
    const [head, ...rest] = act[1].split(/\s*(?::|\bsaying\b|\bthat says\b)\s*/i), q = plain(head.replace(/\b(at|on)\b.*$/i, '')), txt = (quoted(rest.join(': ')) ?? rest.join(': ')).trim();
    const def = EFFECTS.find((f) => plain(f.name) === q || f.id.replace(/-/g, ' ') === q) ?? EFFECTS.find((f) => q.length > 4 && plain(f.name).includes(q));
    if (def) { const tp = def.params.find((p) => p.type === 'text' || p.type === 'lines'); return fx(def.id, `Added ${def.name}.`, txt && tp ? { [tp.key]: tp.type === 'lines' ? txt.split(/\s*,\s*/).join('|') : txt } : undefined); }
    const snd = SOUNDS.find((x) => x.kind === 'hit' && (x.id === q.replace(/ sound$/, '').replace(/ /g, '-') || plain(x.name) === q.replace(/ sound$/, '')));
    if (snd) { const w = when(); return w ? ok(`Added the ${snd.name} sound.`, { op: 'add_sound', sound: snd.id, ...w }) : missing(); }
  }
  r = /^(?:call it|rename (?:it|this|the video) to|title(?: it)?:?)\s+["“'‘]?(.+?)["”'’]?$/i.exec(raw);
  if (r) return ok('Renamed.', { op: 'title', value: r[1] });
  return null;
}

/** Compact description of the edit for a language model. */
export function describeDoc(d: Doc): string {
  const ws = keptWords(d), s = d.style;
  const T = (src: string, t: number) => { const x = toTimeline(d, src, t); return x ? `${x.T.toFixed(2)}s${x.exact ? '' : ' (its word was cut)'}` : 'cut'; };
  let st = 0;
  const clips = d.clips.map((c) => { const l = `${c.id} src=${c.src} at ${st.toFixed(2)}s source ${c.a.toFixed(2)}-${c.b.toFixed(2)}`; st += c.b - c.a; return l; });
  return [
    `VIDEO "${d.title}" ${d.aspect}, ${duration(d).toFixed(1)}s, language ${d.lang}${d.handle ? `, handle ${d.handle}` : ''}`,
    `SOURCES ${d.sources.map((x) => `${x.id} (${x.kind} "${x.name}" ${x.dur.toFixed(1)}s)`).join('; ')}`,
    `CLIPS\n${clips.slice(0, 80).join('\n')}`,
    `STYLE look=${s.look} grade=${s.grade}@${s.gradeAmount} music=${s.music}@${s.musicGain} sounds=${s.sounds} gap=${s.gap} accent=${s.accent} font="${s.font}" captions=${JSON.stringify(s.caption)}`,
    `WORDS id@seconds:text (* highlighted)\n${ws.map((w) => `${w.id}@${w.A.toFixed(2)}:${w.text}${w.hl ? '*' : ''}`).join(' ')}`,
    `EFFECTS\n${d.fx.map((f) => `${f.id} ${f.kind} at ${T(f.src, f.t)} for ${f.dur}s ${JSON.stringify(f.p)}`).join('\n') || 'none'}`,
    `SOUNDS ${d.sfx.map((f) => `${f.id} ${f.sound} at ${T(f.src, f.t)}`).join('; ') || 'none'}`,
    `CATALOGUE\neffects: ${EFFECTS.map((f) => `${f.id}[${f.params.map((p) => p.key + (p.type === 'lines' ? '(a|b|c)' : p.options ? `(${p.options.join('/')})` : '')).join(',')}] ${f.blurb}`).join(' / ')}\ncaptions: ${CAPTIONS.map((c) => c.id).join(', ')}\nlooks: ${LOOKS.map((l) => l.id).join(', ')}\nsounds: ${SOUNDS.filter((x) => x.kind === 'hit').map((x) => x.id).join(', ')}\nmusic: none, ${SOUNDS.filter((x) => x.kind === 'bed').map((x) => x.id).join(', ')}\ngrades: ${GRADES.join(', ')}\nfonts: ${FONT_LIST.join(', ')}`,
  ].join('\n\n');
}
