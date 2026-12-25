import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { PLANS, type PlanId } from '@/lib/plans';
import { supabaseAdmin } from '@/lib/supabase/server';
import { ok } from './http';

export type Kind = 'exports' | 'minutes' | 'messages';
export type State = { plan: PlanId; usage: Record<Kind, number> };
export async function myState(db: SupabaseClient): Promise<State> {
  const d = ok(await db.rpc('my_state')) as State;
  return { plan: d.plan in PLANS ? d.plan : 'free', usage: { exports: Number(d.usage.exports), minutes: Number(d.usage.minutes), messages: Number(d.usage.messages) } };
}
/** Counts against the caller's plan. The database decides the limit. */
export async function take(db: SupabaseClient, kind: Kind, amount: number): Promise<{ allowed: boolean; left: number; limit: number }> {
  const d = ok(await db.rpc('take_usage', { kind, amount })) as { allowed: boolean; left: number; limit: number };
  return { allowed: d.allowed, left: Number(d.left), limit: Number(d.limit) };
}
/** Refund (negative) or settle up (positive). Quietly does nothing without the server key. */
export async function adjust(uid: string, kind: Kind, delta: number) {
  const admin = supabaseAdmin();
  if (admin && delta) await admin.rpc('adjust_usage', { uid, kind, delta });
}
export async function planOf(uid: string): Promise<PlanId> {
  const admin = supabaseAdmin();
  return admin ? (ok(await admin.rpc('plan_of', { uid })) as PlanId) : 'free';
}
