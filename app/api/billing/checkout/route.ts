import { NextResponse } from 'next/server';
import { z } from 'zod';
import { checkout } from '@/server/billing';
import { features, renewing } from '@/server/env';
import { body, fail, requireCaller, route } from '@/server/http';
export const runtime = 'nodejs';
const NAME = { stripe: 'Stripe', paystack: 'Paystack', paypal: 'PayPal' };

export const POST = route(async (req) => {
  const b = await body(req, z.object({ plan: z.enum(['creator', 'studio']), provider: z.enum(['stripe', 'paystack', 'paypal']), mode: z.enum(['subscription', 'pass']).default('subscription') }));
  const me = await requireCaller();
  if (!features()[b.provider]) fail('not_configured', `${NAME[b.provider]} isn't set up on this site yet.`);
  if (b.mode === 'subscription' && !renewing()[b.provider]) fail('not_configured', `Renewing plans through ${NAME[b.provider]} aren't set up yet. You can buy 30 days instead.`);
  return NextResponse.json({ url: await checkout(me, b.plan, b.provider, b.mode) });
});
