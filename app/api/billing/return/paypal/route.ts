import { NextResponse } from 'next/server';
import { paypalReturn } from '@/server/billing';
import { features, siteUrl } from '@/server/env';
export const runtime = 'nodejs';
export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  let paid = false;
  try { paid = features().paypal && (await paypalReturn(q)); } catch { /* the webhook will finish it */ }
  return NextResponse.redirect(`${siteUrl()}/app/settings?paid=${paid ? 1 : 'wait'}`, 303);
}
