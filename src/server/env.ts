import 'server-only';
const e = process.env;
export const siteUrl = () => (e.NEXT_PUBLIC_SITE_URL || (e.VERCEL_PROJECT_PRODUCTION_URL ? `https://${e.VERCEL_PROJECT_PRODUCTION_URL}` : 'http://localhost:3000')).replace(/\/$/, '');
export const accountsReady = () => !!(e.NEXT_PUBLIC_SUPABASE_URL && e.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);
export const adminReady = () => accountsReady() && !!e.SUPABASE_SECRET_KEY;

/** What this deployment can actually do. A switch is on only when every key it needs exists. */
export const features = () => ({
  accounts: accountsReady(),
  transcribe: accountsReady() && !!e.ELEVENLABS_API_KEY,
  chat: accountsReady() && !!e.ANTHROPIC_API_KEY,
  stripe: adminReady() && !!(e.STRIPE_SECRET_KEY && e.STRIPE_WEBHOOK_SECRET),
  paystack: adminReady() && !!e.PAYSTACK_SECRET_KEY,
  paypal: adminReady() && !!(e.PAYPAL_CLIENT_ID && e.PAYPAL_CLIENT_SECRET),
});
/** Whether each provider can take a renewing plan as well as a 30-day pass. */
export const renewing = () => ({
  stripe: features().stripe,
  paystack: features().paystack && !!(e.PAYSTACK_PLAN_CREATOR && e.PAYSTACK_PLAN_STUDIO),
  paypal: features().paypal && !!(e.PAYPAL_PLAN_CREATOR && e.PAYPAL_PLAN_STUDIO && e.PAYPAL_WEBHOOK_ID),
});
export type Network = 'instagram' | 'facebook' | 'youtube' | 'tiktok';
export const NETWORKS: Record<Network, { name: string; id?: string; secret?: string }> = {
  instagram: { name: 'Instagram', get id() { return e.INSTAGRAM_APP_ID; }, get secret() { return e.INSTAGRAM_APP_SECRET; } },
  facebook: { name: 'Facebook', get id() { return e.FACEBOOK_APP_ID; }, get secret() { return e.FACEBOOK_APP_SECRET; } },
  youtube: { name: 'YouTube', get id() { return e.GOOGLE_CLIENT_ID; }, get secret() { return e.GOOGLE_CLIENT_SECRET; } },
  tiktok: { name: 'TikTok', get id() { return e.TIKTOK_CLIENT_KEY; }, get secret() { return e.TIKTOK_CLIENT_SECRET; } },
};
export const networkReady = (n: Network) => adminReady() && !!(NETWORKS[n].id && NETWORKS[n].secret && e.TOKEN_KEY);
