import 'server-only';
import { redirect } from 'next/navigation';
import { NextResponse } from 'next/server';
import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { supabaseAdmin, supabaseServer } from '@/lib/supabase/server';
import { siteUrl } from './env';

export type Code = 'sign_in' | 'upgrade' | 'not_configured' | 'bad_request' | 'failed';
const STATUS: Record<Code, number> = { sign_in: 401, upgrade: 402, not_configured: 503, bad_request: 400, failed: 502 };
export class ApiError extends Error {
  constructor(public code: Code, message: string, public status = STATUS[code]) { super(message); }
}
export const fail = (code: Code, message: string): never => { throw new ApiError(code, message); };

export const errorResponse = (err: unknown) => {
  if (err instanceof ApiError) return NextResponse.json({ error: err.message, code: err.code }, { status: err.status });
  // Message and name only: request bodies, headers and tokens never reach the logs.
  console.error('[suku]', err instanceof Error ? `${err.name}: ${err.message}`.slice(0, 300) : 'unknown error');
  return NextResponse.json({ error: 'Something went wrong on our side. Try again in a minute.', code: 'failed' }, { status: 502 });
};

/** Cookie-authenticated writes must come from our own pages. */
export function sameOrigin(req: Request) {
  const origin = req.headers.get('origin');
  if (!origin) { if (req.headers.get('sec-fetch-site') === 'same-origin') return; throw new ApiError('bad_request', 'This request has to come from Suku itself.', 403); }
  const host = req.headers.get('x-forwarded-host') ?? req.headers.get('host');
  try { const h = new URL(origin).host; if (h === host || h === new URL(siteUrl()).host) return; } catch { /* falls through */ }
  throw new ApiError('bad_request', 'This request has to come from Suku itself.', 403);
}

export async function body<T extends z.ZodType>(req: Request, schema: T, maxBytes = 3_000_000): Promise<z.infer<T>> {
  const text = await req.text();
  if (text.length > maxBytes) fail('bad_request', 'That is too much data for one request.');
  let json: unknown;
  try { json = JSON.parse(text || '{}'); } catch { return fail('bad_request', 'That request was not valid JSON.'); }
  const r = schema.safeParse(json);
  if (!r.success) { const i = r.error.issues[0]; return fail('bad_request', `Check ${i?.path.join('.') || 'the request'}: ${i?.message ?? 'not valid'}.`); }
  return r.data;
}

export type Caller = { id: string; email: string; db: SupabaseClient };
export async function caller(): Promise<Caller | null> {
  const db = await supabaseServer();
  if (!db) return null;
  const { data } = await db.auth.getClaims();
  const c = data?.claims;
  return c?.sub ? { id: c.sub, email: String(c.email ?? ''), db } : null;
}
export async function requireCaller(): Promise<Caller> {
  if (!(await supabaseServer())) fail('not_configured', "Accounts aren't set up on this site yet.");
  return (await caller()) ?? fail('sign_in', 'Sign in to do that.');
}
/** For pages: sends signed-out people to sign in instead of showing an error. */
export async function pageCaller(path = '/app'): Promise<Caller> { return (await caller()) ?? redirect(`/login?next=${encodeURIComponent(path)}`); }
export const requireAdmin = (): SupabaseClient => supabaseAdmin() ?? fail('not_configured', 'This needs the server key, which is not set up yet.');

/** Wraps a route: same-origin check for writes, and one error shape for everything. */
export const route = <A extends unknown[]>(fn: (req: Request, ...rest: A) => Promise<Response>) => async (req: Request, ...rest: A) => {
  try { if (req.method !== 'GET') sameOrigin(req); return await fn(req, ...rest); } catch (err) { return errorResponse(err); }
};
export const safeNext = (next: string | null | undefined, fallback = '/app') =>
  next && /^\/(?![/\\])[^\\\u0000-\u001f]*$/.test(next) ? next : fallback;

/** Throws on a database error, so a failed write never looks like a success. */
export const ok = <T>(r: { data: T; error: { message: string } | null }): T => { if (r.error) throw new Error(`database: ${r.error.message}`); return r.data; };

export async function call(url: string, init: RequestInit & { timeout?: number } = {}): Promise<{ status: number; ok: boolean; json: any; headers: Headers }> {
  const r = await fetch(url, { ...init, signal: AbortSignal.timeout(init.timeout ?? 25_000), cache: 'no-store' });
  const text = await r.text();
  let json: any = {}; try { json = text ? JSON.parse(text) : {}; } catch { /* not JSON */ }
  return { status: r.status, ok: r.ok, json, headers: r.headers };
}
