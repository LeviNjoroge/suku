# Suku agents

Skills and two subagents that help Claude Code edit short talking videos with Suku. Everything here was written for Suku and is built on its engine.

## What is inside

### The edit, in order

| Skill | For |
|---|---|
| `shot-planner` | Script, shot list and framing before you film |
| `best-take` | Comparing several takes, with reasons |
| `first-cut` | Pauses, filler and repeated starts |
| `hook-lines` | The opening line, headline and first visual |
| `caption-care` | Readable captions and misheard words |
| `effect-picker` | Choosing and placing effects |
| `cutaways` | Extra footage, screenshots and pictures |
| `sound-pass` | Sound effects and music |
| `looks-automatic` | Fixing edits that feel machine-made |
| `easy-to-follow` | Sound-off, contrast and flashing checks |
| `post-check` | Last review, render and caption text |

### Kinds of video

| Skill | For |
|---|---|
| `motion-cards` | Charts, comparisons, timelines and lists |
| `product-video` | A short product or app demo |
| `food-video` | Recipes, dishes and kitchens |
| `room-swap` | What is behind you, and what needs another tool |
| `sell-on-chat` | Price, ordering and payment for chat sellers |

### Languages, reuse and working with others

| Skill | For |
|---|---|
| `mixed-language-captions` | Swahili, Sheng and English in one sentence |
| `many-from-one` | Three to five shorts from a long take |
| `carousel-from-video` | Still slides from a take |
| `light-files` | Shorter cuts and smaller files for costly data |
| `content-plan` | A month of ideas from your own notes |
| `client-rounds` | Review rounds with a change log |
| `learn-a-style` | Turning a video you may study into settings |
| `effect-maker` | Adding an effect to the engine (for developers) |

Subagents: `edit-planner` plans without changing anything, and `final-reviewer` looks for faults in a finished edit.

`reference/catalogue.md` lists every effect, caption style, look and sound. A script writes it from the engine.

## Install in Claude Code

From the Suku repository, with Node 22.15 or newer and `npm install` done:

```sh
export SUKU_URL=https://your-suku-address
claude --plugin-dir ./claude-agents
```

Then ask for what you want ("cut the pauses in my latest project"), or call a skill by name, such as `/suku:first-cut`.

## With the Suku connector

`.mcp.json` points at `${SUKU_URL}/api/mcp`. Run `/mcp` in Claude Code and sign in to Suku. It can then list, read, edit and render your projects. Editing and rendering need the Studio plan, and each render counts as a download. It cannot upload footage, copy projects or post anything.

## Without the connector

```sh
node claude-agents/bin/suku-doc.mjs describe public/media/sample-take.json
node claude-agents/bin/suku-doc.mjs auto public/media/sample-take.json --free --out draft.json
node claude-agents/bin/suku-doc.mjs apply draft.json ops.json --out next.json
node claude-agents/bin/suku-doc.mjs check next.json
```

It reads a project document, or a take with `dur`, `w`, `h` and `words`. The editor has no button to save a project document yet, so for now this suits transcripts and testing. The command-line tool needs the repository; if you keep this folder elsewhere, set `SUKU_REPO` to the repository's path. A few skills also use `ffmpeg`, which you install yourself.

## Keep it correct

```sh
node claude-agents/bin/build-catalogue.mjs   # after changing effects, looks, captions or sounds
npm run agents:check                         # runs every op example and checks every id
```

## Licence

Copyright Suku. All rights reserved unless a LICENSE file says otherwise.

> Owner to decide: choose a licence before sharing this folder outside the team.
