#!/usr/bin/env node
// Writes reference/catalogue.md from the engine's own lists. Never edit that file by hand.
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { E, kit } from './engine.mjs';

const cell = (s) => String(s).replace(/\|/g, '\\|'), row = (...c) => `| ${c.map(cell).join(' | ')} |`, head = (...c) => `${row(...c)}\n|${c.map(() => '---').join('|')}|`, plan = (x) => (x.free ? 'free' : 'paid');
const param = (p) => `\`${p.key}\` ${p.type}${p.options ? ` (${p.options.join(', ')})` : ''}${p.type === 'number' ? ` ${p.min} to ${p.max}` : ''}`;
export function catalogue() {
  const o = ['# Suku catalogue', '', 'Made by `node claude-agents/bin/build-catalogue.mjs` from src/engine. Do not edit by hand.', '',
    'A `lines` setting is one string with items split by `|`. A `color` setting left empty uses the brand accent. A `source` setting is the id of an upload in the project.', ''];
  for (const m of E.MOMENTS) o.push(`## Effects: ${m}`, '', head('id', 'name', 'what it does', 'say', 'layer', 'seconds', 'settings', 'plan'), ...E.EFFECTS.filter((f) => f.moment === m).map((f) => row(`\`${f.id}\``, f.name, f.blurb + (f.needsMask ? ' Needs the person cut-out.' : ''), f.say, f.layer, f.dur, f.params.map(param).join('; ') || 'none', plan(f))), '');
  o.push('## Caption styles', '', head('id', 'name', 'note', 'plan'), ...E.CAPTIONS.map((c) => row(`\`${c.id}\``, c.name, c.note, plan(c))), '');
  o.push('## Looks', '', head('id', 'name', 'note', 'captions', 'grade', 'music', 'longest pause', 'plan'), ...E.LOOKS.map((l) => row(`\`${l.id}\``, l.name, l.note, l.style.caption.style, l.style.grade, l.style.music, `${l.style.gap}s`, plan(l))), '');
  for (const [k, t] of [['hit', 'Sounds'], ['bed', 'Music']]) o.push(`## ${t}`, '', head('id', 'name', 'note', 'plan'), ...E.SOUNDS.filter((s) => s.kind === k).map((s) => row(`\`${s.id}\``, s.name, s.note, plan(s))), '');
  o.push('## Grades', '', E.GRADES.map((g) => `\`${g}\``).join(', '), '', '## Fonts', '', E.FONT_LIST.join(', '), '');
  return o.join('\n');
}
export const target = resolve(kit, 'reference/catalogue.md');
if (process.argv[1]?.endsWith('build-catalogue.mjs')) { writeFileSync(target, catalogue()); console.log(`Wrote ${target}`); }
