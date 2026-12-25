import type { Doc, Param, Word } from './types';
import type { TWord } from './timeline';
import { uid } from './types';
import { anchor, clipsFromWords, duration, findRestarts, isFiller, keptWords, norm, speechRegions, tidy } from './timeline';
import { defaults, fxById } from './effects';
import { LOOKS, applyLook } from './looks';
import { SOUNDS } from './sound';
import { captionById } from './captions';

const set = (s: string) => new Set(s.split(' '));
const STOP = set("actually basically really honestly literally probably maybe quite able being been contribute contributed a an and are as at be been but by can could did do does down for from get go going got had has have he her here him his how i i'm i've if in into is it it's its just like made make me more my no not now of off on once one or our out over really she so some than that that's the their them then there these they thing things this those to too up us very was we went were what when where which who will with would you your you're about after again all also because before behind don't every first second third two three " +
  'na ya wa la za kwa ni si katika hii hiyo huyu yake yangu yako wangu wako langu lako sana tu kama lakini au pia bado hapa hapo kila mimi wewe yeye sisi nyinyi wao cha vya pa ku kwanza pili tatu hivyo ndio ndiyo basi sasa kisha ili hata zaidi');
const STRONG = set('never always stop free secret mistake wrong best worst fast faster huge money hate love easy hard broke changed better behind saved instantly nobody everyone truth problem fix proof win lose zero double bure kamwe siri kosa pesa haraka rahisi ngumu bora shida suluhisho ukweli');
const WARMUP = set('okay ok so right alright well yeah yes hey hi hello now um uh sawa haya basi ehe');
const ORD: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, first: 1, second: 2, third: 3, fourth: 4, fifth: 5, firstly: 1, secondly: 2, thirdly: 3, '1': 1, '2': 2, '3': 3, '4': 4, '5': 5, '6': 6, kwanza: 1, pili: 2, tatu: 3, nne: 4, tano: 5, moja: 1, mbili: 2 };
const TENS: Record<string, number> = { ten: 10, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
const LEAD = set("i i've i'm we my our the a an and so but then you your it's is are of to that");
const ends = (s: string) => /[.!?…]["')]?$/.test(s);
const bare = (s: string) => s.replace(/^["'(]+|[.,;:!?…"')]+$/g, '');
const cap = (s: string) => s.charAt(0).toLocaleUpperCase() + s.slice(1);
const n1 = (x: number) => (Math.round(x * 10) / 10).toFixed(1);
const count = (n: number, s: string, p = `${s}s`) => `${n} ${n === 1 ? s : p}`;

/** Sentences by punctuation, or by a real breath where the transcript has none. */
function sentences(ws: TWord[]): TWord[][] {
  const out: TWord[][] = []; let cur: TWord[] = [];
  ws.forEach((w, i) => { cur.push(w); const n = ws[i + 1]; if (!n || ends(w.text) || n.src !== w.src || (cur.length > 3 && n.a - w.b > 0.8)) { out.push(cur); cur = []; } });
  return out;
}
/** A few words that stand on their own: no weak start, no dangling end. */
function phrase(ws: Word[], max: number): string {
  let w = ws.map((x) => x.text); const stopAt = w.findIndex((x, i) => i >= 1 && /[,;:.!?…]$/.test(x)); if (stopAt >= 0 && stopAt < max) w = w.slice(0, stopAt + 1);
  while (w.length > 2 && LEAD.has(norm(w[0]))) w = w.slice(1);
  if (w.length > max) {
    w = w.slice(0, max); while (w.length > 1 && STOP.has(norm(w[w.length - 1]))) w.pop();
    // a trailing "was …" or "that is …" without its ending reads as cut off, so stop before the verb
    const v = w.findIndex((x, i) => i >= 3 && /^(was|is|are|were|has|have|had)$/.test(norm(x))); if (v > 0 && w.length - v <= 2) w = w.slice(0, v);
  }
  return cap(bare(w.join(' ')));
}
/** Of several recordings of the same script, keep the fullest one with the fewest fillers. */
function bestTakes(d: Doc): { drop: Set<string>; n: number } {
  const by = new Map<string, string[]>(), fill = new Map<string, number>();
  for (const w of keptWords(d)) { if (isFiller(w.text)) fill.set(w.src, (fill.get(w.src) ?? 0) + 1); else (by.get(w.src) ?? by.set(w.src, []).get(w.src)!).push(norm(w.text)); }
  const ids = [...by.keys()], drop = new Set<string>(), score = (s: string) => new Set(by.get(s)).size - 1.5 * (fill.get(s) ?? 0);
  const same = (a: string[], b: string[]) => { const m = new Map<string, number>(); for (const x of a) m.set(x, (m.get(x) ?? 0) + 1); let n = 0; for (const x of b) { const k = m.get(x) ?? 0; if (k) { n++; m.set(x, k - 1); } } return n / Math.max(1, Math.min(a.length, b.length)); };
  for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) { const [a, b] = [ids[i], ids[j]]; if (drop.has(a) || drop.has(b) || Math.min(by.get(a)!.length, by.get(b)!.length) < 5) continue; if (same(by.get(a)!, by.get(b)!) > 0.6) drop.add(score(b) >= score(a) ? a : b); }
  return { drop, n: drop.size };
}

/** `freeOnly` keeps the draft to looks, effects and sounds that every plan can export. */
export function autoEdit(input: Doc, o: { look?: string; freeOnly?: boolean } = {}): { doc: Doc; log: string[] } {
  let d: Doc = structuredClone(input); const log: string[] = [];
  const free = !!o.freeOnly, paid = (id: string) => { const l = LOOKS.find((x) => x.id === id); return free && !!l && !l.free; };
  if (o.look && !paid(o.look)) d = applyLook(d, o.look);
  if (paid(d.style.look)) d = applyLook(d, 'plain');
  if (free) { if (!SOUNDS.find((x) => x.id === d.style.music)?.free) d.style.music = 'none'; if (!captionById(d.style.caption.style).free) d.style.caption.style = 'steady'; }
  const look = LOOKS.find((l) => l.id === d.style.look) ?? LOOKS[0], gap = d.style.gap;
  d.fx = []; d.sfx = []; d.words.forEach((w) => { w.hl = false; });

  /* 1. the cut */
  if (new Set(d.clips.map((c) => c.src)).size > 1) { const t = bestTakes(d); if (t.n) { d.clips = d.clips.filter((c) => !t.drop.has(c.src)); log.push(`Kept the best take and set aside ${count(t.n, 'other')}`); } }
  const said = keptWords(d), pausesIn = (from: number, clips: Doc['clips'], was: number) => { const saved = from - duration({ ...d, clips }); if (saved > 0.05) log.push(`Cut ${count(Math.max(1, clips.length - was), 'pause')}, ${n1(saved)} seconds`); };
  if (said.length) {
    const fill = new Set(said.filter((w) => isFiller(w.text)).map((w) => w.id)), again = findRestarts(said), warm = new Set<string>();
    const open = sentences(said.filter((w) => !fill.has(w.id)))[0] ?? []; if (open.length < said.length - fill.size && open.every((w) => WARMUP.has(norm(w.text)))) open.forEach((w) => warm.add(w.id));
    const have = new Set(said.map((w) => w.id)), keep = (w: Word) => have.has(w.id) && !fill.has(w.id) && !again.has(w.id) && !warm.has(w.id);
    if (fill.size) log.push(`Took out ${count(fill.size, 'filler word')}`);
    if (again.size) log.push(`Dropped a start you said twice, ${count(again.size, 'word')}`);
    if (warm.size) log.push(`Skipped the warm-up ("${open.map((w) => w.text).join(' ')}")`);
    const loose = clipsFromWords(d, keep, 1e9); const base = duration({ ...d, clips: loose }), tight = clipsFromWords(d, keep, gap);
    if (tight.length) { pausesIn(base, tight, loose.length); d.clips = tight; }
  }
  // takes with no transcript: go by loudness
  const silent = new Set(d.clips.map((c) => c.src).filter((s) => !d.words.some((w) => w.src === s)));
  if (silent.size) {
    const was = duration(d), n = d.clips.length;
    const clips = tidy(d.clips.flatMap((c) => { const s = d.sources.find((x) => x.id === c.src); if (!silent.has(c.src) || !s?.peaks?.length) return [c]; const r = speechRegions(s.peaks, s.dur, gap).map(([a, b]) => ({ id: uid(), src: c.src, a: Math.max(a, c.a), b: Math.min(b, c.b) })).filter((x) => x.b - x.a > 0.1); return r.length ? r : [c]; }));
    pausesIn(was, clips, n); d.clips = clips;
  }

  /* 2. what matters in the words */
  const ws = keptWords(d), total = duration(d), sen = sentences(ws), src = new Map(d.words.map((w) => [w.id, w]));
  const isNum = (w: Word) => /\d/.test(w.text), worth = (w: Word) => { const k = norm(w.text); return isNum(w) || /[%$€£]/.test(w.text) ? 6 : STRONG.has(k) ? 4 : STOP.has(k) || k.length < 4 ? 0 : k.length >= 8 ? 3 : k.length >= 6 ? 2 : 1; };
  const hot = new Set<string>(), used: number[] = [];
  for (const [i] of ws.map((w, i) => [i, worth(w)] as const).filter(([, s]) => s >= 2).sort((a, b) => b[1] - a[1] || a[0] - b[0])) { if (hot.size >= Math.floor(ws.length / 5)) break; if (used.some((u) => Math.abs(u - i) < 3)) continue; used.push(i); hot.add(ws[i].id); src.get(ws[i].id)!.hl = true; }
  if (hot.size) log.push(`Highlighted ${count(hot.size, 'key word')}`);

  /* 3. effects: one overlay at a time, one sound each */
  const busy: [number, number][] = [], shots: [number, number][] = []; let lastSound = -9;
  const add = (kind: string, at: number | TWord, dur: number, p: Record<string, Param> = {}, word = false) => {
    const def = fxById(kind); if (!def || (free && !def.free)) return false; const T = typeof at === 'number' ? at : at.A, lane = def.layer === 'camera' ? shots : busy;
    dur = Math.min(dur, total - T); if (dur < 0.5 || lane.some(([a, b]) => T < b + 0.1 && T + dur > a - 0.1)) return false;
    const spot = typeof at === 'number' ? anchor(d, at) : { src: at.src, t: at.a }; lane.push([T, T + dur]); d.fx.push({ id: uid(), kind, ...spot, dur: Math.round(dur * 100) / 100, p: { ...defaults(def), ...p } });
    const hit = SOUNDS.find((x) => x.id === def.sound), sound = hit && (!free || hit.free ? hit.id : 'swish');
    if (d.style.sounds && sound && Math.abs(T - lastSound) > 0.4) { d.sfx.push({ id: uid(), sound, ...spot, gain: def.layer === 'camera' ? 0.22 : word ? 0.4 : 0.45 }); lastSound = T; } return true;
  };
  const endOf = (s: TWord[]) => s[s.length - 1].B;

  // points: one, two, three / first, second / kwanza, pili
  const steps: { n: number; i: number; s: TWord[] }[] = [];
  for (const s of sen) for (let j = 0; j < Math.min(3, s.length); j++) { const n = ORD[norm(s[j].text)], lead = s.slice(0, j).every((w) => /^(the|ya|la|cha|wa|na|and|then|number|namba|step|hatua)$/.test(norm(w.text))); if (n && lead && n === steps.length + 1) { steps.push({ n, i: j, s }); break; } }
  const points = steps.length > 1 ? steps : [], pointAt = new Set(points.map((x) => x.s));

  // the opening line
  const first = sen.find((s) => s.length >= 3 && !pointAt.has(s)) ?? sen[0];
  if (first && first[0].A < 6) {
    const w = first.map((x) => x.text); let line = bare(w.join(' ')); if (w.length > 10) { const c = w.findIndex((x, i) => i > 2 && i < 10 && /[,;:]$/.test(x)); line = c > 0 ? bare(w.slice(0, c + 1).join(' ')) : phrase(first, 9); }
    const next = points[0]?.s[0].A ?? Infinity; if (add('headline', 0, Math.min(2.8, Math.max(1.6, endOf(first) + 0.2), next - 0.15), { text: cap(line) })) log.push(`Wrote the opening headline: "${cap(line)}"`);
  }
  let badges = 0;
  for (const p of points) { let rest: TWord[] = p.s.slice(p.i + 1); if (!rest.length) rest = sen[sen.indexOf(p.s) + 1] ?? []; if (add('step-badge', p.s[p.i], Math.min(2.4, Math.max(1.4, endOf(rest.length ? rest : p.s) - p.s[p.i].A)), { n: p.n, text: phrase(rest, 5) })) badges++; }
  if (badges) log.push(`Numbered ${count(badges, 'point')}`);

  // figures
  let figures = 0;
  for (const s of sen) for (let i = 0; i < s.length; i++) {
    const w = s[i], nx = s[i + 1] ? norm(s[i + 1].text) : '', pc = /^(percent|asilimia)$/.test(nx), k = norm(w.text), raw = bare(w.text); let v = '';
    if (/^[$€£]?\d[\d,.]*(%|k|m|x|\+)?$/i.test(raw)) { const n = parseFloat(raw.replace(/[^\d.]/g, '')); if (pc) v = `${raw}%`; else if (/[%$€£kmx+]/i.test(raw) || (n >= 10 && !/^(19|20)\d\d$/.test(raw))) v = raw; } else if (pc && TENS[k]) v = `${TENS[k]}%`;
    if (!v && /^asilimia$/.test(k) && s[i + 1] && /^\d+/.test(s[i + 1].text)) v = `${bare(s[i + 1].text)}%`;
    if (!v) continue;
    const after = s.slice(i + (pc ? 2 : 1), i + (pc ? 5 : 4)), way = s.some((x) => /^(down|less|fewer|lower|dropped|cut)$/.test(norm(x.text))) ? ' down' : s.some((x) => /^(up|more|higher|grew|doubled)$/.test(norm(x.text))) ? ' up' : '';
    const label = after.length ? phrase(after, 3).toLowerCase() : phrase(s.slice(0, Math.min(3, i)), 2).toLowerCase() + way;
    if (add('count-up', w, Math.max(1, Math.min(2.4, endOf(s) - w.A + 0.6, (sen[sen.indexOf(s) + 1]?.[0].A ?? 1e9) - w.A - 0.12)), { value: v, label })) figures++;
  }
  if (figures) log.push(`Animated ${count(figures, 'number')}`);

  // the ask, in the last part of the video
  for (const s of [...sen].reverse()) {
    if (s[0].A < total * 0.5) break; const k = s.map((w) => norm(w.text)), find = (r: RegExp) => { const i = k.findIndex((x, j) => r.test(x) && (j < 3 || /^(and|then|to|please|na|or|so)$/.test(k[j - 1]))); return i; }; let i: number, done = '', len = Math.max(1.8, Math.min(3, total - s[0].A));
    if ((i = find(/^comment$/)) >= 0) { const w = s.slice(i + 1).find((x) => !/^(the|word|below|down|with|a|neno)$/.test(norm(x.text)) && !STOP.has(norm(x.text))); if (w && add('comment-word', s[i], len, { word: bare(w.text).toLocaleUpperCase(), why: '' })) done = 'comment'; }
    else if ((i = find(/^(follow|subscribe|nifuate|jiunge)$/)) >= 0) { if (add('follow', s[i], len, { button: k[i] === 'subscribe' ? 'Subscribe' : 'Follow' })) done = 'follow'; }
    else if ((i = find(/^(save|hifadhi)$/)) >= 0) { if (add('save-this', s[i], len, { text: phrase(s.slice(i), 6) }) || add('swash', s[i], len, { text: phrase(s.slice(i), 6) })) done = 'save'; }
    else if ((i = k.indexOf('link')) >= 0) { if (add('link-nudge', s[i], len, { url: 'Get the link', text: phrase(s.slice(i), 6) }) || add('swash', s[i], len, { text: phrase(s, 6) })) done = 'link'; }
    else if ((i = find(/^(try|jaribu)$/)) >= 0) { if (add('swash', s[i], len, { text: phrase(s.slice(i), 7) })) done = 'try'; }
    if (done) { log.push(done === 'try' ? 'Underlined what to do next' : `Added a ${done} prompt at the end`); break; }
  }

  // one big word behind you, for looks that like it
  if (look.prefer?.includes('back-word')) { const w = ws.filter((x) => hot.has(x.id) && !isNum(x) && bare(x.text).length <= 10).sort((a, b) => worth(b) - worth(a)).find((x) => add('back-word', x, 1.8, { text: bare(x.text).toLocaleUpperCase() }, true)); if (w) log.push(`Put "${bare(w.text)}" behind you`); }

  // zooms land on the highlighted words, never closer than the look's rhythm
  const moves = (look.prefer ?? []).filter((k) => fxById(k)?.layer === 'camera' && (!free || fxById(k)!.free)); if (!moves.length) moves.push('punch-in'); let last = -look.zoomEvery / 2, zooms = 0;
  const marks: (TWord | number)[] = ws.length ? ws.filter((w) => hot.has(w.id)) : d.clips.reduce<number[]>((a, c) => [...a, a[a.length - 1] + c.b - c.a], [0]).slice(1, -1);
  for (const w of marks) { const T = typeof w === 'number' ? w : w.A; if (T - last < look.zoomEvery || T < 0.8) continue; const s = typeof w === 'number' ? null : sen.find((x) => x.includes(w)), kind = moves[zooms % moves.length], len = kind === 'impact' ? 0.6 : Math.min(kind === 'slow-push' ? 4 : 2, Math.max(1, s ? endOf(s) - T : 1.6)); if (add(kind, w, len)) { last = T; zooms++; } }
  if (zooms) log.push(`Added ${count(zooms, 'zoom')}`);

  const order = (x: { src: string; t: number }) => { let s = 0; for (const c of d.clips) { if (c.src === x.src && x.t >= c.a - 1e-4 && x.t < c.b) return s + x.t - c.a; s += c.b - c.a; } return s; };
  d.fx.sort((a, b) => order(a) - order(b)); d.sfx.sort((a, b) => order(a) - order(b));
  if (!log.length) log.push('Nothing needed cutting');
  log.push(`${look.name} look, ${n1(duration(d))} seconds long`);
  return { doc: d, log };
}
