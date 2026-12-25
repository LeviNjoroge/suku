# Suku build contracts
Suku is an ORIGINAL short-video editor (talking-head clips -> finished vertical videos). It competes with other AI reel editors but copies none:
never open ~/research (a competitor's repos), never reuse a competitor's names, text, artwork, layouts or mascots (no rabbits, no cream+red). Invent our own.
Stack: Next 16 App Router, React 19, TypeScript strict, plain CSS (CSS modules or a scoped .css file; NO tailwind). Import alias `@/*` -> src/*.
Look: ink #0b1526, ground #f4f6fa, cobalt #1f4bff, mango #ffb000 (tokens in app/globals.css). Bricolage Grotesque heads, Instrument Sans body. Editor/dashboard chrome uses the --night* tokens in the editor, light ground elsewhere. No violet, no gradients-as-decoration, no emoji as icons (inline SVG, 1.75 stroke).
Copy: plain, short, specific, second person. No hype, no invented customers, reviews, numbers or awards. Never say something is live/connected when it isn't.
Already written, do not edit (ask in your report if a change is needed): src/engine/{types,timeline,draw,captions}.ts, src/lib/plans.ts, src/ui/Logo.tsx, app/layout.tsx, app/globals.css, next.config.ts. Read types/timeline/draw/captions first.
Do NOT run `npm install`, `next build` or `next dev` unless your brief says so (others share this folder). `npx tsc --noEmit -p .` is fine; ignore errors in files you don't own.

## Engine (owner: ENGINE) — pure TS, no DOM globals except optional OffscreenCanvas/document.createElement for scratch canvases; relative imports inside src/engine must carry the `.ts`-less form used already
effects.ts
  type ParamDef = { key: string; label: string; type: 'text'|'lines'|'number'|'color'|'select'|'source'; default: Param; options?: string[]; min?: number; max?: number }   // 'lines' = items joined by '|', 'source' = a Source id
  type Head = { x: number; y: number; w: number; top: number }      // normalised 0..1 frame coords, face centre / width / top of hair
  type FxEnv = { c: Ctx; W: number; H: number; p: Record<string, Param>; k: number /*0..1 progress*/; t: number /*s since start*/; dur: number; io: number /*0..1 eased in+out envelope*/; head: Head; accent: string; ink: string; font: string; handle: string; insert?: { img: CanvasImageSource; w: number; h: number } | null }
  type FxDef = { id; name; moment: string; blurb: string; say: string /*example instruction*/; layer: 'behind'|'over'|'full'|'camera'; free?: boolean; needsMask?: boolean; dur: number; sound?: string; params: ParamDef[]; camera?(e): { z: number; x: number; y: number; r: number }; frame?(e): { x; y; w; h; r } /*px rect the footage shrinks to*/; bg?(e): void; draw?(e): void }
  export const MOMENTS: string[]; export const EFFECTS: FxDef[]; export const fxById(id): FxDef | undefined; export const defaults(def): Record<string, Param>
render.ts
  interface MediaFrames { frame(src: string): { img: CanvasImageSource; w: number; h: number } | null; mask(src: string): CanvasImageSource | null }   // mask: white/opaque alpha where the person is, same framing as the frame
  renderFrame(c: Ctx, W, H, doc: Doc, T: number, media: MediaFrames, o?: { watermark?: boolean }): void
  needed(doc, T): { src: string; t: number }[]       // main take first, then inserts
  usesMask(doc): boolean; activeFx(doc, T): { fx: Fx; def: FxDef; start: number }[]
sound.ts
  SOUNDS: { id; name; kind: 'hit'|'bed'; note; free? }[]; renderSound(id, sr): Float32Array   // synthesised, no files
  mixdown(doc, voices: Map<string, { sr: number; data: Float32Array }>, sr = 48000): { l: Float32Array; r: Float32Array }  // cuts voice per clips with 6ms fades, adds hits, loops music bed ducked under voice, soft-limits
looks.ts   LOOKS: { id; name; note; free?; style: Partial<Style> & { caption?: Partial<CaptionStyle> }; zoomEvery: number; swatch: string[] }[]; applyLook(doc, id): Doc
auto.ts    autoEdit(doc, o?: { look?: string }): { doc: Doc; log: string[] }   // whole first draft from transcript
ops.ts     OpSchema (zod 4 discriminated union on `op`), type Op, applyOps(doc, ops: Op[]): { doc: Doc; log: string[]; errors: string[] }, opsJsonSchema(): object, parseCommand(doc, text): { ops: Op[]; reply: string } | null (offline plain-English parser), describeDoc(doc): string (compact text for an AI: duration, words with ids + timeline times, effects, style, catalogue ids)
index.ts   re-exports everything

## Editor (owner: EDITOR) — src/editor/**, app/try/page.tsx, app/edit/[id]/page.tsx, app/render/page.tsx
Works with NO account and NO env vars at /try: projects + media kept in IndexedDB. `/try?sample=1` opens the bundled sample (public/media/sample-take.mp4 + .json: {file,dur,w,h,words:[{a,b,text}]}), CC BY 4.0 footage, synthetic voice.
Signed in: /edit/<projectId> reads/writes `projects` and storage through supabaseBrowser(). window.__suku.render({ doc, urls: {[srcId]: string}, watermark, uploadUrl? }) on /render returns { bytes: number, base64?: string } (used by the render worker).
src/editor/catalog-preview.tsx exports <FxPreview kind="effect"|"caption"|"look" id={string} className? active? /> : small canvas that plays that item over /media/loop-a.mp4 with matte /media/loop-a-matte.mp4 (grey = person; both 540x960, 24fps, ~7-8s; loop-b likewise). Only animates while on screen; honours reduced motion (still frame). WEBSITE uses it.

## Backend (owner: BACKEND) — src/server/**, src/lib/supabase/{client,server}.ts, app/api/**, app/(account)/** (login, app, app/styles, app/schedule, app/settings, oauth/consent, auth/callback), proxy.ts, supabase/migrations/*.sql, worker/**, scripts/**, .env.example
src/lib/supabase/client.ts: supabaseBrowser(): SupabaseClient | null (null when env missing). Env: NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, SUPABASE_SECRET_KEY (server only), NEXT_PUBLIC_SITE_URL.
Tables: profiles, projects(id uuid pk default gen_random_uuid(), user_id uuid default auth.uid(), title text, doc jsonb, thumb text, created_at, updated_at), styles(id,user_id,name,style jsonb,uses int), subscriptions, billing_events, usage, social_accounts, posts, render_jobs. Buckets (private): `media`, `exports`; object path `<uid>/<projectId>/<sourceId>.<ext>` and `<uid>/<projectId>/<timestamp>.mp4`.
GET  /api/me -> { user: {id,email}|null, plan: PlanId, limits: Plan, usage: {exports,minutes,messages}, features: { accounts, transcribe, chat, stripe, paystack, paypal } }   (200 always)
POST /api/transcribe { path: string /*media bucket, 16k mono wav/m4a*/, seconds: number, lang?: string } -> { words: {a,b,text}[], lang }   (path must start with caller's uid)
POST /api/chat { message, doc (peaks stripped), history: {role,text}[] } -> { reply: string, ops: Op[] }
POST /api/learn { frames: string[] /*jpeg data URLs <= 8, <= 480px*/, stats: { cutsPerMin, dur } } -> { name, notes: string[], style: DeepPartial<Style> }
POST /api/exports { projectId?: string } -> { allowed: boolean, watermark: boolean, left: number }
POST /api/posts { projectId?, exportPath, caption, title, at: ISO, accounts: string[] } -> { ids }   ; DELETE /api/posts?id=
POST /api/billing/checkout { plan, provider: 'stripe'|'paystack'|'paypal', mode: 'subscription'|'pass' } -> { url }  ; POST /api/billing/manage -> { url } | { ok }
Errors: { error: string (human sentence), code: 'sign_in'|'upgrade'|'not_configured'|'bad_request'|'failed' } with 401/402/503/400/502.

## Website (owner: WEBSITE) — app/(site)/**, app/sitemap.ts, app/robots.ts, app/opengraph-image.tsx, src/site/**
Routes: / , /effects , /effects/[id] , /free , /guides , /guides/[slug] , /pricing , /privacy , /terms. Primary action everywhere: "Edit a video" -> /try . Sign in -> /login.
