// Lets Node run the engine's TypeScript directly: adds the missing ".ts" to relative imports,
// and marks the one type that is imported alongside values.
import { registerHooks } from 'node:module';
registerHooks({
  resolve(spec, ctx, next) {
    if (/^\.\.?\//.test(spec) && !/\.[a-z]+$/.test(spec)) return next(`${spec}.ts`, ctx);
    return next(spec, ctx);
  },
  load(url, ctx, next) {
    const r = next(url, ctx);
    if (/\/src\/engine\/.*\.ts$/.test(url) && r.source) return { ...r, source: String(r.source).replace(/import \{ Ctx,/g, 'import { type Ctx,') };
    return r;
  },
});
