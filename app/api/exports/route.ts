import { NextResponse } from 'next/server';
import { z } from 'zod';
import { PLANS } from '@/lib/plans';
import { body, requireCaller, route } from '@/server/http';
import { myState, take } from '@/server/usage';
export const runtime = 'nodejs';

export const POST = route(async (req) => {
  await body(req, z.object({ projectId: z.string().max(64).optional() }));
  const me = await requireCaller();
  const r = await take(me.db, 'exports', 1);
  const { plan } = await myState(me.db);
  return NextResponse.json({ allowed: r.allowed, watermark: PLANS[plan].watermark, left: r.left });
});
