import test from 'node:test';
import assert from 'node:assert/strict';
import { alignScript, autoEdit, duration, emptyDoc } from '../../src/engine/index';
test('a pasted script still lets pauses be cut', () => {
  const dur = 20, rate = 60, talk = [[0.5, 4], [6, 10], [12.5, 19]];
  const peaks = Array.from({ length: dur * rate }, (_, i) => (talk.some(([a, b]) => i / rate >= a && i / rate < b) ? 0.5 : 0.003));
  const d = emptyDoc('t'); d.sources = [{ id: 's', name: 's', kind: 'video', dur, w: 720, h: 1280, peaks }]; d.clips = [{ id: 'c', src: 's', a: 0, b: dur }];
  d.words = alignScript('s', 'Here is the first thing I want to say. Then a second point about planning every shoot. Last of all, film it twice and keep the better one because it saves time.', peaks, dur);
  const r = autoEdit(d); const left = duration(r.doc);
  assert.ok(r.doc.clips.length >= 3, `clips ${r.doc.clips.length}`); assert.ok(left > 13 && left < 16, `left ${left}`);
});
