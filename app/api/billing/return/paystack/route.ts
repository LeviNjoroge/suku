import { NextResponse } from 'next/server';
import { paystackReturn } from '@/server/billing';
import { features, siteUrl } from '@/server/env';
export const runtime = 'nodejs';
export async function GET(req: Request) {
  const ref = new URL(req.url).searchParams.get('reference');
  let paid = false;
  try { paid = !!ref && features().paystack && (await paystackReturn(ref)); } catch { /* the webhook will finish it */ }
  return NextResponse.redirect(`${siteUrl()}/app/settings?paid=${paid ? 1 : 'wait'}`, 303);
}
