import 'server-only';
import { cookies } from 'next/headers';
import { createServerClient } from '@supabase/ssr';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export const supabaseEnv = () => {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  return url && key ? { url, key } : null;
};
const stateless = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } };

/** Acts as the signed-in person: row security applies. */
export async function supabaseServer(): Promise<SupabaseClient | null> {
  const env = supabaseEnv();
  if (!env) return null;
  const jar = await cookies();
  return createServerClient(env.url, env.key, {
    cookies: {
      getAll: () => jar.getAll(),
      setAll: (list) => { try { list.forEach(({ name, value, options }) => jar.set(name, value, options)); } catch { /* server components can't set cookies; proxy.ts refreshes them */ } },
    },
  }) as unknown as SupabaseClient;
}

/** Acts as whoever holds this access token: row security applies. Used by the Claude connector. */
export function supabaseForToken(token: string): SupabaseClient | null {
  const env = supabaseEnv();
  return env ? createClient(env.url, env.key, { ...stateless, global: { headers: { Authorization: `Bearer ${token}` } } }) : null;
}

/** Skips row security. Only for webhooks, queues and writes people must not make themselves. */
export function supabaseAdmin(): SupabaseClient | null {
  const env = supabaseEnv(), key = process.env.SUPABASE_SECRET_KEY;
  return env && key ? createClient(env.url, key, stateless) : null;
}
