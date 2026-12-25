import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
/** Every file under a folder, going down as far as needed. */
export async function listAll(db: SupabaseClient, bucket: string, folder: string): Promise<string[]> {
  const out: string[] = [];
  for (let offset = 0; ; offset += 100) {
    const { data, error } = await db.storage.from(bucket).list(folder, { limit: 100, offset });
    if (error) throw new Error(`storage: ${error.message}`);
    for (const f of data ?? []) { const p = `${folder}/${f.name}`; if (f.id === null) out.push(...(await listAll(db, bucket, p))); else out.push(p); }
    if ((data?.length ?? 0) < 100) return out;
  }
}
export async function removeFolder(db: SupabaseClient, bucket: string, folder: string) {
  const files = await listAll(db, bucket, folder);
  for (let i = 0; i < files.length; i += 100) { const { error } = await db.storage.from(bucket).remove(files.slice(i, i + 100)); if (error) throw new Error(`storage: ${error.message}`); }
  return files.length;
}
