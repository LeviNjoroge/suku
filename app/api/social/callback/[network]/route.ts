import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { hmac, same } from '@/server/crypto';
import { networkReady, siteUrl } from '@/server/env';
import { caller } from '@/server/http';
import { exchange, isNetwork, PostError, saveAccounts } from '@/server/social';
export const runtime = 'nodejs';
export const maxDuration = 60;

export async function GET(req: Request, ctx: { params: Promise<{ network: string }> }) {
  const { network } = await ctx.params, q = new URL(req.url).searchParams;
  const back = (m: string) => { const r = NextResponse.redirect(`${siteUrl()}/app/schedule?note=${m}`, 303); r.cookies.set('suku_connect', '', { path: '/api/social/callback', maxAge: 0 }); return r; };
  if (!isNetwork(network) || !networkReady(network)) return back('not_ready');
  const me = await caller();
  if (!me) return back('try_again');
  const [saved = '', verifier = ''] = ((await cookies()).get('suku_connect')?.value ?? '').split('|'), state = q.get('state') ?? '';
  const [nonce, exp, sig = ''] = state.split('.');
  // The state must match this browser's cookie, and be signed for this person and this network.
  if (!saved || !same(saved, state) || Number(exp) < Date.now() || !same(sig, hmac('sha256', process.env.TOKEN_KEY!, `${nonce}.${network}.${me.id}.${exp}`))) return back('try_again');
  const code = q.get('code');
  if (!code) return back('cancelled');
  try {
    const r = await saveAccounts(me.id, network, await exchange(network, code.replace(/#_$/, ''), verifier));
    return back(r.saved ? (r.skipped ? 'connected_some' : 'connected') : 'full');
  } catch (e) {
    console.error('[suku] connect', network, e instanceof PostError ? e.message : e instanceof Error ? e.name : '');
    return back('refused');
  }
}
