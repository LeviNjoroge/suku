import { NextResponse } from 'next/server';
import { PLANS } from '@/lib/plans';
import { hmac, random } from '@/server/crypto';
import { networkReady, siteUrl } from '@/server/env';
import { caller } from '@/server/http';
import { authUrl, isNetwork } from '@/server/social';
import { myState } from '@/server/usage';
export const runtime = 'nodejs';

/** A plain link, so a person lands here from the Schedule page. Nothing is stored until the network sends them back. */
export async function GET(req: Request, ctx: { params: Promise<{ network: string }> }) {
  const { network } = await ctx.params, back = (m: string) => NextResponse.redirect(`${siteUrl()}/app/schedule?note=${m}`, 303);
  if (req.headers.get('sec-fetch-site') === 'cross-site') return back('try_again');
  if (!isNetwork(network) || !networkReady(network)) return back('not_ready');
  const me = await caller();
  if (!me) return NextResponse.redirect(`${siteUrl()}/login?next=/app/schedule`, 303);
  if (!PLANS[(await myState(me.db)).plan].accounts) return back('upgrade');
  const verifier = random(48), nonce = random(18), exp = Date.now() + 10 * 60_000;
  const payload = `${nonce}.${network}.${me.id}.${exp}`, state = `${nonce}.${exp}.${hmac('sha256', process.env.TOKEN_KEY!, payload)}`;
  const res = NextResponse.redirect(authUrl(network, state, verifier), 303);
  res.cookies.set('suku_connect', `${state}|${verifier}`, { httpOnly: true, sameSite: 'lax', secure: siteUrl().startsWith('https'), path: '/api/social/callback', maxAge: 600 });
  return res;
}
