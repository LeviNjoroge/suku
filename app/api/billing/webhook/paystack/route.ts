import { NextResponse } from 'next/server';
import { paystackWebhook } from '@/server/billing';
import { features } from '@/server/env';
export const runtime = 'nodejs';
export const maxDuration = 60;

export async function POST(req: Request) {
  if (!features().paystack) return NextResponse.json({ error: 'Not set up', code: 'not_configured' }, { status: 503 });
  try {
    const raw = await req.text();
    const result = await paystackWebhook(raw, req.headers.get('x-paystack-signature'));
    if (result === null) return NextResponse.json({ error: 'Signature does not match', code: 'bad_request' }, { status: 400 });
    if (result === 'other_user' || result === 'no_user') console.error('[suku] paystack webhook needs a look:', result);
    return NextResponse.json({ ok: true, result });
  } catch (e) {
    // A 500 makes the provider send it again. Nothing was recorded, so the retry counts.
    console.error('[suku] paystack webhook', e instanceof Error ? e.message.slice(0, 200) : '');
    return NextResponse.json({ error: 'Try again', code: 'failed' }, { status: 500 });
  }
}
