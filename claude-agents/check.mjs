#!/usr/bin/env node
// Checks the kit against the engine: op examples run, ids exist, the catalogue is current, files are well formed.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { E, kit, repo, toDoc } from './bin/engine.mjs';
import { catalogue, target } from './bin/build-catalogue.mjs';

const bad = [], say = (f, m) => bad.push(`${f}: ${m}`), read = (p) => readFileSync(resolve(kit, p), 'utf8');
const skills = readdirSync(resolve(kit, 'skills')), agents = readdirSync(resolve(kit, 'agents')).filter((f) => f.endsWith('.md'));
const mcp = readFileSync(resolve(repo, 'src/server/mcp.ts'), 'utf8'), tools = [...mcp.matchAll(/registerTool\('([a-z_]+)'/g)].map((m) => m[1]);
const items = E.opsJsonSchema().items, ops = (items.oneOf ?? items.anyOf).map((o) => o.properties);
const known = new Set([
  ...E.EFFECTS.flatMap((f) => [f.id, ...f.params.flatMap((p) => [p.key, p.type, ...(p.options ?? [])]), f.layer]), ...E.CAPTIONS.map((c) => c.id), ...E.LOOKS.map((l) => l.id), ...E.SOUNDS.map((s) => s.id), ...E.GRADES,
  ...ops.flatMap((p) => [p.op.const, ...Object.keys(p), ...Object.keys(p.patch?.properties ?? {})]), ...tools, ...skills, ...agents.map((a) => a.slice(0, -3)),
  // command words and engine names the text explains
  'none', 'true', 'false', 'describe', 'auto', 'apply', 'check', 'suku', 'id', 'camera', 'behind', 'over', 'full', 'say', 'blurb', 'moment', 'free', 'draw', 'box', 'io', 'head', 'k', 't', 'u', 'dur', 'c', 'bg', 'frame', 'tsc', 'low', 'top', 'fade', 'seg', 'fit', 'limit', 'layer', 'ffmpeg',
]);
const sample = toDoc(JSON.parse(readFileSync(resolve(repo, 'public/media/sample-take.json'), 'utf8')));
let blocks = 0;

function page(file, src, folder) {
  const m = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(src); if (!m) return say(file, 'no frontmatter');
  const get = (k) => new RegExp(`^${k}:\\s*(.+)$`, 'm').exec(m[1])?.[1].trim();
  if (get('name') !== folder) say(file, `name is "${get('name')}", expected "${folder}"`);
  const d = get('description') ?? ''; if (d.length < 60 || d.length > 600) say(file, `description is ${d.length} characters`); if (/: /.test(d) && !/^["']/.test(d)) say(file, 'description has ": " and needs quotes');
  for (const b of m[2].matchAll(/```json op\n([\s\S]*?)```/g)) {
    blocks++; let list; try { list = JSON.parse(b[1]); } catch (e) { say(file, `block ${blocks} is not JSON: ${e.message}`); continue; }
    list = Array.isArray(list) ? list : [list];
    for (const o of list) { const r = E.OpSchema.safeParse(o); if (!r.success) say(file, `${JSON.stringify(o)} -> ${r.error.issues[0].path.join('.')} ${r.error.issues[0].message}`); }
    // run it for real; only ids that belong to someone's own project may be unknown here
    for (const e of E.applyOps(sample, list).errors) if (!/^There is no (effect|clip|sound|upload) with id "(FX|CLIP|SOUND|UPLOAD)_/.test(e)) say(file, e);
  }
  const prose = m[2].replace(/```[\s\S]*?```/g, ''); for (const t of prose.matchAll(/`([a-z][a-z0-9_-]*)`/g)) if (!known.has(t[1])) say(file, `\`${t[1]}\` is not an id, setting, op or tool`);
  for (const t of src.matchAll(/\$\{CLAUDE_PLUGIN_ROOT\}\/([\w./-]+)/g)) if (!existsSync(resolve(kit, t[1]))) say(file, `${t[1]} does not exist`);
  return m[2];
}
for (const s of skills) { const f = `skills/${s}/SKILL.md`; if (!existsSync(resolve(kit, f))) { say(f, 'missing'); continue; } const src = read(f), n = src.trimEnd().split('\n').length; page(f, src, s); if (n < 50 || n > 120) say(f, `${n} lines, expected 50 to 120`); if (!/```json op/.test(src)) say(f, 'has no op example'); for (const h of ['## Steps', '## Common mistakes', '## Finish check']) if (!src.includes(h)) say(f, `no "${h}" section`); }
for (const a of agents) page(`agents/${a}`, read(`agents/${a}`), a.slice(0, -3));
for (const f of ['.claude-plugin/plugin.json', '.mcp.json']) try { JSON.parse(read(f)); } catch (e) { say(f, e.message); }
for (const t of read('README.md').matchAll(/`([a-z]+(?:-[a-z]+)+)`/g)) if (!known.has(t[1])) say('README.md', `\`${t[1]}\` is unknown`);
if (!existsSync(target) || readFileSync(target, 'utf8') !== catalogue()) say('reference/catalogue.md', 'out of date; run node claude-agents/bin/build-catalogue.mjs');
if (bad.length) { console.error(bad.join('\n')); process.exit(1); }
console.log(`Clean: ${skills.length} skills, ${agents.length} agents, ${blocks} op blocks, ${E.EFFECTS.length} effects in the catalogue.`);
