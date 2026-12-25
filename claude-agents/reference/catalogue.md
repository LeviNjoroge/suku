# Suku catalogue

Made by `node claude-agents/bin/build-catalogue.mjs` from src/engine. Do not edit by hand.

A `lines` setting is one string with items split by `|`. A `color` setting left empty uses the brand accent. A `source` setting is the id of an upload in the project.

## Effects: Hook

| id | name | what it does | say | layer | seconds | settings | plan |
|---|---|---|---|---|---|---|---|
| `back-word` | Word behind you | One huge word stands behind your head. Needs the person cut-out. | put the word FASTER behind me when I say "style" | behind | 2.4 | `text` text; `color` color | free |
| `word-wall` | Word wall | Your phrase fills the wall behind you, row after row. Needs the person cut-out. | fill the wall with "keep going" | behind | 3 | `text` text; `color` color | paid |
| `text-ring` | Text ring | A ring of words turns slowly around your head. Needs the person cut-out. | put a ring of text around me | behind | 4 | `text` text; `color` color | paid |
| `rays` | Sun rays | Bold beams of your colour turn behind you. Needs the person cut-out. | add sun rays behind me | behind | 2.5 | `color` color | paid |
| `headline` | Headline card | Your opening line on a solid card, readable with the sound off. | add a headline: Three changes that saved my edits | over | 2.8 | `text` text; `color` color | free |
| `typed-search` | Typed search | A search box types out the question your video answers. | type a search: how to edit faster | over | 3 | `text` text | paid |
| `notice` | Notification | A phone-style alert drops in from the top. | show a notification: Payment received | over | 3 | `title` text; `text` text | paid |
| `countdown` | Countdown ring | A ring drains as the seconds tick down. | add a 5 second countdown | over | 5 | `from` number 1 to 60 | paid |
| `slam` | Word slam | Words hit the screen one at a time, as big as they fit. | slam the words "stop scrolling now" | over | 2 | `text` text | paid |

## Effects: Emphasis

| id | name | what it does | say | layer | seconds | settings | plan |
|---|---|---|---|---|---|---|---|
| `punch-in` | Punch in | A quick zoom on your face, held while you make the point. | zoom in on "style" | camera | 1.8 | `amount` number 0.2 to 2 | free |
| `lean` | Lean | Tips the shot a few degrees for a wry aside. | tilt the shot | camera | 1.6 | `amount` number 0.2 to 2 | paid |
| `impact` | Impact | The shot jolts once, like a fist on the table. | shake on "stop" | camera | 0.6 | `amount` number 0.2 to 2 | free |
| `sticker` | Sticker outline | A thick white edge cuts you out like a sticker. Needs the person cut-out. | outline me | behind | 1.8 | `color` color | paid |
| `echoes` | Echoes | Coloured copies of your outline fan out behind you. Needs the person cut-out. | add echoes behind me | behind | 1.8 | `color` color | paid |
| `pointer` | Drawn arrow | A hand-drawn arrow points at you, with a note. | point an arrow at me saying "this guy" | over | 2.4 | `text` text; `color` color | paid |
| `swash` | Underlined phrase | A phrase with a brush line painted under it. | underline "every single day" | over | 2.2 | `text` text; `color` color | free |
| `ring-mark` | Marker ring | A marker circles you twice, like a coach on a replay. | circle my head | over | 2 | `color` color | paid |
| `cross-out` | Crossed out | The old idea gets struck through and replaced. | cross out "hours" and write "minutes" | over | 2.6 | `wrong` text; `right` text | paid |
| `stamp` | Rubber stamp | A verdict lands with a thump and a slight tilt. | stamp it APPROVED | over | 2 | `text` text; `color` color | paid |

## Effects: List

| id | name | what it does | say | layer | seconds | settings | plan |
|---|---|---|---|---|---|---|---|
| `split-board` | Split board | You take one half; your points fill the other. | split the screen with a list: plan, film, post | over | 6 | `title` text; `items` lines; `board` color | paid |
| `tick-list` | Checklist | Points arrive one by one and tick themselves off. | add a checklist: script, light, sound | over | 5 | `title` text; `items` lines | free |
| `step-badge` | Step badge | A numbered badge marks which point you are on. | add step 2: film it twice | over | 2.2 | `n` number 0 to 99; `text` text | free |

## Effects: Proof

| id | name | what it does | say | layer | seconds | settings | plan |
|---|---|---|---|---|---|---|---|
| `back-count` | Number behind you | A figure counts up at full height behind your shoulders. Needs the person cut-out. | count to 70% behind me | behind | 2.6 | `value` text; `color` color | paid |
| `count-up` | Count up | A figure runs up to its final value. | show 70% less editing time | over | 2.6 | `value` text; `label` text | free |
| `bars` | Bar chart | Compare up to six values with bars that grow in turn. | add a bar chart: Mon: 3, Tue: 5, Wed: 9 | over | 4 | `title` text; `items` lines | paid |
| `trend` | Line graph | A line draws itself to the latest value. | add a line graph: 2, 3, 5, 9 | over | 3.6 | `title` text; `items` lines | paid |
| `share` | Ring chart | A ring fills to show a share out of a hundred. | show 64 percent as a ring | over | 3 | `value` number 0 to 100; `label` text | paid |
| `versus` | This or that | Two options side by side; the better one lights up. | compare by hand vs with Suku | over | 3.6 | `left` text; `leftItems` lines; `right` text; `rightItems` lines | paid |
| `rating` | Star rating | Stars fill to your real score, with a line under them. | show a 4.8 rating | over | 3 | `value` number 0 to 5; `label` text | paid |

## Effects: Demo

| id | name | what it does | say | layer | seconds | settings | plan |
|---|---|---|---|---|---|---|---|
| `corner` | Corner seat | You shrink into the corner while a panel takes over. | move me to the corner and show the steps | over | 6 | `title` text; `items` lines; `src` source; `board` color | paid |
| `code` | Code block | Lines of code type in on a dark panel. | show code: npm install \| npm start | over | 4.5 | `file` text; `items` lines | paid |
| `browser` | Browser window | Shows your screenshot or clip inside a clean browser frame. | show my website in a browser | over | 4.5 | `src` source; `url` text | paid |
| `picture` | Picture card | Drops a picture beside your point, with an optional note. | show my picture | over | 3.2 | `src` source; `text` text | paid |
| `cutaway` | Cutaway | Fills the screen with other footage while you keep talking. | cut to my clip | full | 2.6 | `src` source; `move` select (in, out, still) | free |

## Effects: Story

| id | name | what it does | say | layer | seconds | settings | plan |
|---|---|---|---|---|---|---|---|
| `slow-push` | Slow push | The frame creeps closer as the thought builds. | zoom in slowly | camera | 5 | `amount` number 0.2 to 2 | free |
| `pull-back` | Pull back | Starts close, then eases out to show the whole scene. | zoom out | camera | 3 | `amount` number 0.2 to 2 | paid |
| `house-lights` | House lights | The room goes dark and only you stay lit. Needs the person cut-out. | dim the room | behind | 3 | `amount` number 0.2 to 1 | paid |
| `print` | Framed print | The shot becomes a printed photo with a note under it. | frame me like a photo saying "day one" | over | 3.5 | `text` text; `board` color | paid |
| `name-tag` | Name tag | Your name and what you do, on two short strips. | add my name | over | 3.5 | `name` text; `role` text | free |
| `quote` | Pull quote | A line worth remembering, set in serif with its source. | add a quote: Done beats perfect | over | 3.6 | `text` text; `by` text | paid |
| `chat` | Chat bubbles | A short message exchange plays out line by line. | show a chat: Is it ready? \| Almost \| Send it | over | 4.5 | `items` lines | paid |
| `comment` | Viewer comment | Pins the comment you are answering to the screen. | show the comment: How long did it take? | over | 3.5 | `text` text; `from` text | paid |
| `milestones` | Milestones | Dots on a line mark where you started and where you are. | add a timeline: 2021 started \| 2024 quit my job | over | 4.2 | `items` lines | paid |

## Effects: Section

| id | name | what it does | say | layer | seconds | settings | plan |
|---|---|---|---|---|---|---|---|
| `studio` | Colour studio | Swaps your room for a clean sweep of one colour. Needs the person cut-out. | put me on a blue background | behind | 4 | `color` color | paid |
| `grid-hall` | Grid hall | You stand in a room drawn from perspective lines. Needs the person cut-out. | put me in the grid room | behind | 4 | `color` color | paid |
| `chapter` | Chapter bar | A slim bar names the part and shows how far along you are. | add a chapter: The fix | over | 3 | `text` text; `part` number 1 to 12; `of` number 1 to 12 | free |

## Effects: Call to action

| id | name | what it does | say | layer | seconds | settings | plan |
|---|---|---|---|---|---|---|---|
| `price-tag` | Price tag | A swinging tag with the price, and the old one struck out. | add a price tag: $19, was $29 | over | 3 | `price` text; `was` text; `color` color | paid |
| `confetti` | Confetti | Paper bursts from both sides and falls behind your head. | add confetti | over | 3 | none | free |
| `follow` | Follow nudge | Your handle with a button that gets pressed. | ask them to follow me | over | 3 | `handle` text; `button` text | free |
| `comment-word` | Comment a word | Tells viewers exactly what to type in the comments. | ask them to comment GUIDE | over | 3.2 | `word` text; `why` text | free |
| `save-this` | Save prompt | A bookmark drops in and fills with colour. | tell them to save this | over | 2.6 | `text` text | paid |
| `link-nudge` | Link prompt | Shows the address and where to find it. | show my link | over | 3 | `url` text; `text` text | paid |

## Effects: Transition

| id | name | what it does | say | layer | seconds | settings | plan |
|---|---|---|---|---|---|---|---|
| `whip` | Whip | The shot whips sideways into the next one. | add a whip at 0:12 | camera | 0.4 | none | paid |
| `flash` | Flash | A single white frame-burst that fades fast. | flash at 0:08 | full | 0.35 | `color` color | free |
| `wipe` | Colour wipe | Two bands of your colours sweep across the cut. | wipe at 0:15 | full | 0.8 | `color` color; `second` color | paid |

## Effects: Mood

| id | name | what it does | say | layer | seconds | settings | plan |
|---|---|---|---|---|---|---|---|
| `mono-moment` | Black and white | Colour drains away for a serious beat. | go black and white here | full | 3 | `amount` number 0.2 to 2 | paid |
| `warm-film` | Warm film | Golden tone, soft grain and darker corners. | make this part look like film | full | 4 | `amount` number 0.2 to 2 | paid |
| `tape` | Old tape | Scan lines, a tracking band and a running clock. | make it look like an old tape | full | 3 | `text` text | paid |
| `letterbox` | Letterbox | Black bars slide in for a film-trailer beat. | add black bars | full | 3.5 | `amount` number 0.2 to 2 | paid |
| `light-leak` | Light leak | Warm light spills across from the edge of the frame. | add a light leak | full | 2.6 | `color` color | paid |

## Caption styles

| id | name | note | plan |
|---|---|---|---|
| `steady` | Steady | Clean bold words; the one being said takes your colour. | free |
| `marker` | Marker | A highlighter sweeps under each word as it lands. | free |
| `bounce` | Bounce | Each word springs in with a thick outline. | free |
| `tile` | Tile | Words sit on solid tiles, like a sign being built. | paid |
| `subtitle` | Subtitle | A quiet strip for long talks and interviews. | free |
| `poster` | Poster | Tall condensed capitals, one or two words at a time. | paid |
| `column` | Column | Serif lines with the key word set large in italics. | paid |
| `chalk` | Chalk | Hand-lettered words with a wobble and an underline. | paid |
| `terminal` | Terminal | Typed letter by letter with a block cursor. | paid |
| `slice` | Slice | Words are cut in half and snap back together. | paid |
| `ladder` | Ladder | Each word climbs up from below its line. | paid |
| `stencil` | Stencil | Outlined line that fills with colour as you speak. | paid |
| `pebble` | Pebble | Soft round letters on a rounded pill. | free |
| `glow` | Lamp | Words light up like a bulb warming. | paid |
| `stack` | Stack | One word per row, the key word filling the width. | paid |
| `ticket` | Ticket | A torn paper strip with inked type. | paid |

## Looks

| id | name | note | captions | grade | music | longest pause | plan |
|---|---|---|---|---|---|---|---|
| `plain` | Plain | Clean captions, honest colour, mango for the key words. | steady | none | none | 0.45s | free |
| `cobalt` | Cobalt | Blue highlighter, crisp cuts, a steady beat. | marker | punch | market | 0.35s | free |
| `loud` | Loud | Springy outlined words and frequent zooms. | bounce | punch | runway | 0.25s | free |
| `interview` | Interview | A quiet caption strip and room to breathe. | subtitle | none | none | 0.7s | free |
| `porchlight` | Porch light | Warm evening colour with soft strings. | steady | warm | porch | 0.5s | free |
| `pocket` | Pocket | Rounded letters on friendly pills. | pebble | none | workshop | 0.4s | free |
| `broadsheet` | Broadsheet | Serif lines and measured pacing for essays. | column | film | dawn | 0.55s | paid |
| `billboard` | Billboard | Tall capitals, two words at a time, big words behind you. | poster | punch | runway | 0.28s | paid |
| `chalkboard` | Chalkboard | Hand lettering for lessons and how-tos. | chalk | warm | workshop | 0.45s | paid |
| `console` | Console | Typed captions and cool light for software people. | terminal | cool | late-bus | 0.4s | paid |
| `nightshift` | Night shift | Blue dusk, glowing words, low chords. | glow | dusk | late-bus | 0.5s | paid |
| `proofroom` | Proof room | Black and white with one hard red. | tile | mono | runway | 0.35s | paid |
| `receipt` | Receipt | Inked paper strips for prices, tests and reviews. | ticket | film | porch | 0.4s | paid |
| `climb` | Climb | Words rise line by line over a lifted grade. | ladder | cool | market | 0.32s | paid |

## Sounds

| id | name | note | plan |
|---|---|---|---|
| `click` | Click | A light button press | free |
| `pop` | Pop | Something appears | free |
| `tick` | Tick | One step of a list | free |
| `ding` | Ding | A clear bell | free |
| `thud` | Thud | A heavy landing | free |
| `paper` | Paper flick | A page turning | paid |
| `swish` | Swish | A quick slide | free |
| `whoosh` | Whoosh | A big move | free |
| `shutter` | Shutter | A camera taking a picture | free |
| `type-key` | Key press | One typewriter key | paid |
| `riser` | Riser | Builds to a reveal | paid |
| `sub-drop` | Low drop | A deep falling note | paid |
| `coin` | Coin | Money or a small win | free |
| `error` | Wrong answer | Two low buzzes | paid |
| `chime` | Chime | Four rising notes | free |
| `stamp` | Stamp | Ink on paper | paid |
| `bubble` | Bubble | A message arriving | paid |
| `zip` | Zip | A fast pull | paid |
| `marimba` | Wood note | One warm mallet note | paid |
| `kick` | Kick | A single drum hit | paid |
| `snap` | Snap | Two fingers | paid |
| `glitch` | Glitch | A broken signal | paid |
| `switch` | Light switch | Lights on or off | paid |

## Music

| id | name | note | plan |
|---|---|---|---|
| `porch` | Porch | Unhurried plucked strings, 84 bpm | free |
| `market` | Market day | Bright mallets and shaker, 112 bpm | free |
| `late-bus` | Late bus | Dusty chords and brushes, 72 bpm | paid |
| `runway` | Runway | Driving bass pulse, 124 bpm | paid |
| `dawn` | Dawn | Slow held chords, no drums | paid |
| `workshop` | Workshop | A bouncy, curious tune, 100 bpm | paid |

## Grades

`none`, `warm`, `cool`, `punch`, `mono`, `film`, `dusk`

## Fonts

Bricolage Grotesque Variable, Instrument Sans Variable, Anton, Archivo Black, DM Serif Display, Caveat Brush, Space Mono, Bebas Neue, Baloo 2
