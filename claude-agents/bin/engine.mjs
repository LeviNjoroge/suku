// Finds the Suku repository and loads its engine straight from TypeScript.
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
export const kit = resolve(here, '..');
export const repo = [process.env.SUKU_REPO, resolve(kit, '..'), process.cwd()].find((p) => p && existsSync(resolve(p, 'src/engine/index.ts')));
if (!repo) { console.error('Suku\'s engine was not found. Set SUKU_REPO to the folder that holds src/engine.'); process.exit(2); }
const load = (p) => import(pathToFileURL(resolve(repo, p)).href);
await load('tests/unit/loader.mjs');
export const E = await load('src/engine/index.ts');

/** A project document from a project file, or from a take: { dur, w, h, words: [{ a, b, text }] }. */
export function toDoc(j, name = 'Take') {
  const d = j?.doc ?? j;
  if (Array.isArray(d?.clips) && d.style) return d;
  if (!Array.isArray(d?.words) || !(d.dur > 0)) throw new Error('This file is neither a Suku project nor a take with words and a duration.');
  const out = E.emptyDoc(name);
  out.sources = [{ id: 's1', name: d.file ?? name, kind: 'video', dur: d.dur, w: d.w ?? 1080, h: d.h ?? 1920 }];
  out.words = d.words.map((w, i) => ({ id: `w${i}`, src: 's1', a: w.a, b: w.b, text: w.text }));
  out.clips = [{ id: 'c0', src: 's1', a: 0, b: d.dur }];
  return out;
}
