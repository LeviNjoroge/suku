// Creates the renewing plans at Paystack and PayPal from src/lib/plans.ts, then prints the lines for your env.
// Run: node --experimental-strip-types scripts/setup-billing.mjs   (keys come from the environment or .env.local)
import { existsSync } from 'node:fs';
import { PLANS } from '../src/lib/plans.ts';
for (const f of ['.env.local', '.env']) if (existsSync(f)) process.loadEnvFile(f);
const e = process.env, out = [];
const send = async (url, init) => {
  const r = await fetch(url, init), j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`${new URL(url).pathname} answered ${r.status}: ${j.message ?? j.error_description ?? ''}`);
  return j;
};
const paid = [PLANS.creator, PLANS.studio];

if (e.PAYSTACK_SECRET_KEY) {
  const base = e.PAYSTACK_BASE_URL || 'https://api.paystack.co', headers = { Authorization: `Bearer ${e.PAYSTACK_SECRET_KEY}`, 'Content-Type': 'application/json' };
  const have = (await send(`${base}/plan?perPage=100`, { headers })).data ?? [];
  for (const p of paid) {
    const name = `Suku ${p.name}`, amount = p.kes * 100;
    const found = have.find((x) => x.name === name && x.amount === amount && x.currency === 'KES' && x.interval === 'monthly');
    const code = found?.plan_code ?? (await send(`${base}/plan`, { method: 'POST', headers, body: JSON.stringify({ name, amount, interval: 'monthly', currency: 'KES' }) })).data.plan_code;
    out.push(`PAYSTACK_PLAN_${p.id.toUpperCase()}=${code}`);
  }
} else console.log('Paystack skipped: PAYSTACK_SECRET_KEY is not set.');

if (e.PAYPAL_CLIENT_ID && e.PAYPAL_CLIENT_SECRET) {
  const base = e.PAYPAL_BASE_URL || (e.PAYPAL_ENV === 'live' ? 'https://api-m.paypal.com' : 'https://api-m.sandbox.paypal.com');
  const { access_token } = await send(`${base}/v1/oauth2/token`, { method: 'POST', headers: { Authorization: `Basic ${Buffer.from(`${e.PAYPAL_CLIENT_ID}:${e.PAYPAL_CLIENT_SECRET}`).toString('base64')}`, 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'grant_type=client_credentials' });
  const headers = (id) => ({ Authorization: `Bearer ${access_token}`, 'Content-Type': 'application/json', 'PayPal-Request-Id': id });
  const product = await send(`${base}/v1/catalogs/products`, { method: 'POST', headers: headers('suku-product-1'), body: JSON.stringify({ name: 'Suku', description: 'Short video editor', type: 'SERVICE', category: 'SOFTWARE' }) });
  for (const p of paid) {
    const plan = await send(`${base}/v1/billing/plans`, { method: 'POST', headers: headers(`suku-${p.id}-${p.usd}`), body: JSON.stringify({ product_id: product.id, name: `Suku ${p.name}`, status: 'ACTIVE',
      billing_cycles: [{ frequency: { interval_unit: 'MONTH', interval_count: 1 }, tenure_type: 'REGULAR', sequence: 1, total_cycles: 0, pricing_scheme: { fixed_price: { value: p.usd.toFixed(2), currency_code: 'USD' } } }],
      payment_preferences: { auto_bill_outstanding: true, payment_failure_threshold: 2 } }) });
    out.push(`PAYPAL_PLAN_${p.id.toUpperCase()}=${plan.id}`);
  }
} else console.log('PayPal skipped: PAYPAL_CLIENT_ID and PAYPAL_CLIENT_SECRET are not set.');
console.log(out.length ? `\nAdd these to your environment:\n${out.join('\n')}` : '\nNothing was created. Stripe needs no setup here: prices are sent with each checkout.');
