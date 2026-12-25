import test from 'node:test';
import assert from 'node:assert/strict';
import { findRestarts, type Word } from '../../src/engine/index';
const say = (s: string): Word[] => { let t = 0; return s.split(' ').flatMap((x, i) => { if (x === '|') { t += 0.7; return []; } const a = t; t += 0.3; return [{ id: `${i}`, src: 's', a, b: t, text: x }]; }); };
const dropped = (s: string) => { const w = say(s), d = findRestarts(w); return w.filter((x) => d.has(x.id)).map((x) => x.text).join(' '); };
test('repeating on purpose is kept', () => {
  for (const s of ['contributed by people like you, people like me.', "I've been editing for a while, 2011, and I've been very interested", 'we will win, | we will win, | we will win.', 'I came to Nairobi. | I came to work.']) assert.equal(dropped(s), '', s);
});
test('a dropped sentence start is removed', () => {
  assert.equal(dropped('Two, I put the | Two, I put the big word behind me'), 'Two, I put the');
  assert.equal(dropped('The best part— The best part is the walk'), 'The best part—');
});
