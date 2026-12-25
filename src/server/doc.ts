import 'server-only';
import { z } from 'zod';
import { defaultStyle, type Doc } from '@/engine/types';
import { applyOps, OpSchema, type Op } from '@/engine/ops';

const id = z.string().min(1).max(80), num = z.number().finite();
const Param = z.union([z.string().max(2000), z.number(), z.boolean()]);
/** Shape check for a document that came from outside. Unknown keys are kept, wrong types are refused. */
const DocSchema = z.looseObject({
  v: z.literal(1), title: z.string().max(200), aspect: z.enum(['9:16', '4:5', '1:1', '16:9']), lang: z.string().max(20), handle: z.string().max(80),
  sources: z.array(z.looseObject({ id, name: z.string().max(300), kind: z.enum(['video', 'image']), dur: num, w: num, h: num })).max(200),
  clips: z.array(z.looseObject({ id, src: id, a: num, b: num })).max(5000),
  words: z.array(z.looseObject({ id, src: id, a: num, b: num, text: z.string().max(200) })).max(40000),
  fx: z.array(z.looseObject({ id, kind: z.string().max(80), src: id, t: num, dur: num, p: z.record(z.string(), Param) })).max(1000),
  sfx: z.array(z.looseObject({ id, sound: z.string().max(80), src: id, t: num, gain: num })).max(1000),
  style: z.looseObject({ caption: z.looseObject({}) }),
});
export function parseDoc(x: unknown): Doc | null {
  const r = DocSchema.safeParse(x);
  if (!r.success) return null;
  const d = r.data as unknown as Doc, base = defaultStyle();
  return { ...d, style: { ...base, ...d.style, caption: { ...base.caption, ...d.style.caption } } };
}
/** Keeps the operations that are well formed and that the engine accepts on this document. */
export function goodOps(doc: Doc, raw: unknown): { ops: Op[]; dropped: string[]; doc: Doc; log: string[] } {
  const ops: Op[] = [], dropped: string[] = [], log: string[] = [];
  let now = doc;
  for (const o of (Array.isArray(raw) ? raw : []).slice(0, 80)) {
    const r = OpSchema.safeParse(o);
    if (!r.success) { dropped.push(`One edit was not in a form Suku understands (${String((o as { op?: unknown })?.op ?? 'unknown').slice(0, 40)}).`); continue; }
    try {
      const next = applyOps(now, [r.data]);
      if (next.errors.length && !next.log.length) { dropped.push(...next.errors); continue; }
      now = next.doc; ops.push(r.data); log.push(...next.log); dropped.push(...next.errors);
    } catch { dropped.push(`The ${r.data.op} edit could not be applied.`); }
  }
  return { ops, dropped, doc: now, log };
}
