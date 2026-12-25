---
name: effect-maker
description: "Add a new effect to Suku's engine in src/engine/effects.ts, or fix an existing one. Use when a developer wants a new overlay, camera move, layout, transition or mood in the Suku repository."
---

# Effect maker

This one is for people working in the Suku repository. An effect is one object in the `EFFECTS` array. The editor, chat, connector and this kit's catalogue all read that array.

## Steps

1. Read the types at the top of `effects.ts`, then two effects close to your idea.
2. Say in one sentence what the viewer understands sooner because of it. No sentence, no effect.
3. Search the catalogue. A new setting on an existing effect is often enough.
4. Design it from scratch. Do not trace another app's artwork, name, icons or characters.
5. Add the object. Choose an unused id in lower case with hyphens; projects store it, so it can never change.
6. Run `npx tsc --noEmit -p .` and `npm test`.
7. Draw the contact sheets: `python3 tests/visual/contact.py /tmp/sheets`. Look at tall, wide and square.
8. Rebuild the catalogue: `node claude-agents/bin/build-catalogue.mjs`, then `npm run agents:check`.
9. Try it on a take with `node ${CLAUDE_PLUGIN_ROOT}/bin/suku-doc.mjs apply`. Once deployed, `edit_project` knows the new id too.

A small overlay, complete:

```ts
{ id: 'my-note', name: 'Margin note', moment: 'Emphasis', blurb: 'A short note on a plain card.',
  say: 'add a note: check the date', layer: 'over', dur: 2.4, sound: 'paper', params: [pT('text', 'Note', 'check the date')],
  draw: (e) => box(e, 800, 170, 'low', (c) => {
    card(c, { x: -400, y: -75, w: 800, h: 150 }, 28, WHITE);
    fit(c, S(e, 'text'), 700, 64, e.font, wt(e));
    text(c, S(e, 'text'), 0, 0, INK);
  }) },
```

Try an effect with its settings changed, not only the defaults:

```json op
[{ "op": "add_effect", "kind": "stamp", "at": 3, "dur": 2, "params": { "text": "CHECKED", "color": "#1E9E63" } }]
```

## The contract

| Part | Rule |
|---|---|
| `layer` | `behind` the person, `over` everything, `full` frame, or `camera` |
| `camera` | Returns zoom, shift and turn. End at 1, 0, 0, 0 or the shot jumps |
| `frame`, `bg` | For layouts: where the footage goes, and what is behind it |
| `k`, `t`, `io` | Progress 0 to 1, seconds since the start, and an envelope that rises and falls |
| `say` | One instruction a person would really type |

- **Off the face.** Use `box`. It finds space from `head` and moves captions. If you draw without it, work out the position from `head` yourself.
- **In and out.** Multiply opacity or size by `io`. `box` already does the fade.
- **Any size.** Inside `box`, draw in 1080-wide units. Outside it, multiply lengths by `U(e)`.
- **Long text.** Use `fit` or `wrapFit`.
- **Same every time.** Use `rand(i)`, never `Math.random` or the clock, or the export will differ from the preview.
- **No `ctx.filter`.** The project avoids it for Safari. Use blend modes.
- **Opacity.** Multiply with `fade`; setting `globalAlpha` outright undoes the envelope.

## Common mistakes

- Setting `needsMask` but drawing something unreadable when there is no mask.
- Sample text that makes a claim, such as an invented review score.
- White text with no shadow or card, lost on a white wall.
- Editing `reference/catalogue.md` by hand.

## Finish check

- [ ] Type check, tests and `npm run agents:check` are clean.
- [ ] You looked at tall, wide and square sheets, plus a frame near the start and end.
- [ ] Eyes and mouth are clear with a normal head-and-chest frame.
- [ ] The id, name and design are Suku's own.
