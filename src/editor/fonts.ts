import type { Doc } from '@/engine/types';
import { FONT_LIST } from '@/engine/draw';

/** Canvas text never triggers a font download, so ask for every face and the letters this edit uses. */
export async function loadFonts(doc: Doc) {
  const sample = ('Aa0 ' + doc.words.map((w) => w.text).join('') + doc.fx.map((f) => Object.values(f.p).join('')).join('')).slice(0, 3000);
  await Promise.allSettled(FONT_LIST.flatMap((f) => [`400 40px "${f}"`, `800 40px "${f}"`, ...(f === 'DM Serif Display' ? [`italic 400 40px "${f}"`] : [])]).map((f) => document.fonts.load(f, sample)));
}
