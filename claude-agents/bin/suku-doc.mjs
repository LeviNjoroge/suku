#!/usr/bin/env node
// Work on a Suku project file without the connector.
import { readFileSync, writeFileSync } from 'node:fs';
import { E, toDoc } from './engine.mjs';

const HELP = `Usage: node suku-doc.mjs <command> <project.json> [...]
  describe FILE                          transcript with ids and times, clips, effects, style, catalogue
  auto     FILE [--look ID] [--free] [--out OUT]   first draft; --free uses only free items
  apply    FILE OPS.json [--out OUT]     run a list of ops in order
  check    FILE                          look for problems before rendering
FILE is a project document, or a take: { "dur", "w", "h", "words": [{ "a", "b", "text" }] }.
Nothing is written unless you pass --out.`;
const args = process.argv.slice(2), opt = (n) => { const i = args.indexOf(n); return i < 0 ? undefined : args.splice(i, 2)[1]; }, flag = (n) => { const i = args.indexOf(n); return i >= 0 && !!args.splice(i, 1); };
const out = opt('--out'), look = opt('--look'), free = flag('--free'), [cmd, file, second] = args;
const read = (p) => JSON.parse(readFileSync(p, 'utf8'));
const save = (d) => { if (out) { writeFileSync(out, JSON.stringify(d, null, 2)); console.log(`Saved ${out}`); } else console.log('Not saved. Add --out FILE to keep it.'); };

/** Problems a person would notice. Each line says where. */
export function problems(d) {
  const bad = [], words = E.keptWords(d), total = E.duration(d), spoken = words.map((w) => w.text).join(' ').toLowerCase(), heard = (v) => spoken.includes(String(v).toLowerCase().replace(/[%$]/g, '')), at = (x) => E.toTimeline(d, x.src, x.t), s = (n) => `${n.toFixed(1)}s`;
  if (!d.clips.length) return ['There is no footage in this project.'];
  const fill = words.filter((w) => E.isFiller(w.text)); if (fill.length) bad.push(`${fill.length} filler word(s) left: ${fill.slice(0, 5).map((w) => `${w.text} at ${s(w.A)}`).join(', ')}`);
  const again = E.findRestarts(words); if (again.size) bad.push(`A start is said twice: ${words.filter((w) => again.has(w.id)).slice(0, 6).map((w) => w.text).join(' ')}`);
  words.forEach((w, i) => { const p = words[i - 1]; if (p && w.A - p.B > Math.max(0.9, d.style.gap + 0.1)) bad.push(`${s(w.A - p.B)} of silence before "${w.text}" at ${s(p.B)}`); });
  if (words.length && words[0].A > 0.6) bad.push(`Nobody speaks for the first ${s(words[0].A)}`);
  if (words.length && !d.style.caption.on) bad.push('Captions are off, so the video says nothing with the sound down');
  if (d.style.caption.on && (d.style.caption.y > 0.86 || d.style.caption.y < 0.1)) bad.push(`Captions sit at ${d.style.caption.y}, where app buttons can cover them`);
  if (words.length > 10 && words.filter((w) => w.hl).length > words.length / 5) bad.push('More than one word in five is highlighted');
  const fx = d.fx.map((f) => ({ f, def: E.fxById(f.kind), p: at(f) })).filter((x) => x.def);
  for (const x of fx) {
    if (!x.p) { bad.push(`${x.def.name} (${x.f.id}) sits on footage that was cut, so it never shows`); continue; }
    if (!x.p.exact) bad.push(`${x.def.name} (${x.f.id}) lost its word; it now lands at ${s(x.p.T)}`);
    if (x.p.T + x.f.dur > total + 0.05) bad.push(`${x.def.name} at ${s(x.p.T)} runs past the end`);
    for (const q of x.def.params) {
      const v = x.f.p[q.key];
      if (q.type === 'source' && !v && x.f.kind !== 'corner') bad.push(`${x.def.name} at ${s(x.p.T)} has no picture or clip chosen`);
      if ((q.type === 'text' || q.type === 'lines') && typeof v === 'string' && v && v === q.default && !heard(v) && q.key !== 'button' && x.f.kind !== 'tape') bad.push(`${x.def.name} at ${s(x.p.T)} still shows the sample text "${v}"`);
    }
    if (x.f.kind === 'follow' && !x.f.p.handle && !d.handle) bad.push('The follow nudge has no handle and will show @yourname');
  }
  const over = fx.filter((x) => x.p && x.def.layer !== 'camera').sort((a, b) => a.p.T - b.p.T);
  over.forEach((x, i) => { const p = over[i - 1]; if (p && x.p.T < p.p.T + p.f.dur - 0.05) bad.push(`${p.def.name} and ${x.def.name} are on screen together at ${s(x.p.T)}`); });
  for (const x of d.sfx) if (!at(x)) bad.push(`A ${x.sound} sound sits on footage that was cut`);
  return bad;
}

const run = () => {
  if (!cmd || !file || cmd === 'help') return console.log(HELP);
  const d = toDoc(read(file));
  if (cmd === 'describe') console.log(E.describeDoc(d));
  else if (cmd === 'auto') {
    if (look && !E.LOOKS.some((l) => l.id === look)) throw new Error(`There is no look called "${look}".`);
    const r = E.autoEdit(d, { look, freeOnly: free }); console.log(r.log.map((l) => `- ${l}`).join('\n')); save(r.doc);
  } else if (cmd === 'apply') {
    if (!second) throw new Error('Give the ops file too: apply FILE OPS.json');
    const ops = read(second), r = E.applyOps(d, Array.isArray(ops) ? ops : ops.ops); console.log(r.log.map((l) => `- ${l}`).join('\n') || 'Nothing changed.');
    if (r.errors.length) { console.log(`Skipped:\n${r.errors.map((l) => `- ${l}`).join('\n')}`); process.exitCode = 1; } save(r.doc);
  } else if (cmd === 'check') { const p = problems(d); console.log(p.length ? p.map((l) => `- ${l}`).join('\n') : `Clean. ${E.duration(d).toFixed(1)} seconds.`); if (p.length) process.exitCode = 1; }
  else throw new Error(`Unknown command "${cmd}".\n${HELP}`);
};
if (process.argv[1]?.endsWith('suku-doc.mjs')) try { run(); } catch (e) { console.error(e.message); process.exitCode = 2; }
