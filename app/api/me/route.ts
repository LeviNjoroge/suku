import { NextResponse } from 'next/server';
import { PLANS } from '@/lib/plans';
import { features } from '@/server/env';
import { caller } from '@/server/http';
import { myState, type State } from '@/server/usage';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  let user: { id: string; email: string } | null = null;
  let state: State = { plan: 'free', usage: { exports: 0, minutes: 0, messages: 0 } };
  try {
    const me = await caller();
    if (me) { user = { id: me.id, email: me.email }; state = await myState(me.db); }
  } catch (e) { console.error('[suku] me', e instanceof Error ? e.message : ''); }
  return NextResponse.json({ user, plan: state.plan, limits: PLANS[state.plan], usage: state.usage, features: features() }, { headers: { 'Cache-Control': 'no-store' } });
}
