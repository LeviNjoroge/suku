import { NextResponse } from 'next/server';
import { manage, renewingRow } from '@/server/billing';
import { fail, requireCaller, route } from '@/server/http';
export const runtime = 'nodejs';
export const POST = route(async () => {
  const me = await requireCaller();
  const row = (await renewingRow(me.id)) ?? fail('bad_request', 'You have no renewing plan to manage.');
  return NextResponse.json(await manage(row));
});
