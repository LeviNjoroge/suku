import type { SupabaseClient } from '@supabase/supabase-js';
import type { Doc, Source, Style } from '@/engine/types';
import { defaultStyle, emptyDoc, uid } from '@/engine/types';

export type Saved = { id: string; title: string; updated: number; thumb?: string };
export type SavedStyle = { id: string; name: string; style: Style; isDefault?: boolean };
export interface Store {
  kind: 'local' | 'cloud'; uid?: string;
  load(id: string): Promise<Doc | null>;
  save(id: string, doc: Doc, thumb?: string): Promise<void>;
  blob(id: string, s: Source, tick?: (k: number) => void): Promise<Blob | null>;
  putBlob(id: string, s: Source, b: Blob, tick?: (k: number) => void): Promise<string | undefined>;
  styles(): Promise<SavedStyle[]>; saveStyle(name: string, s: Style): Promise<void>; dropStyle(id: string): Promise<void>;
}
const DB = 'suku';
let db: Promise<IDBDatabase> | null = null;
const open = () => (db ??= new Promise((ok, no) => { const r = indexedDB.open(DB, 1); r.onupgradeneeded = () => { for (const s of ['projects', 'blobs', 'styles']) if (!r.result.objectStoreNames.contains(s)) r.result.createObjectStore(s); }; r.onsuccess = () => ok(r.result); r.onerror = () => { db = null; no(r.error); }; }));
async function tx<T>(store: string, mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> { const d = await open(); return new Promise((ok, no) => { const t = d.transaction(store, mode), r = f(t.objectStore(store)); t.oncomplete = () => ok(r.result); t.onerror = () => no(t.error); t.onabort = () => no(t.error ?? new Error('This browser is out of storage space.')); }); }
const getBlob = (k: string) => tx<Blob | undefined>('blobs', 'readonly', (s) => s.get(k));
const putBlob = (k: string, b: Blob) => tx('blobs', 'readwrite', (s) => s.put(b, k));
const DEF = 'suku.defaultStyle';
export const defaultStyleId = () => { try { return localStorage.getItem(DEF); } catch { return null; } };
export const setDefaultStyle = (id: string | null) => { try { if (id) localStorage.setItem(DEF, id); else localStorage.removeItem(DEF); } catch { /* private mode */ } };

/** Older or partial documents still open. */
export function heal(x: unknown, title?: string): Doc {
  const e = emptyDoc(title), d = (x && typeof x === 'object' ? x : {}) as Partial<Doc>, s = defaultStyle(), arr = <T,>(v: T[] | undefined): T[] => (Array.isArray(v) ? v : []);
  return { ...e, ...d, title: d.title || title || e.title, sources: arr(d.sources), clips: arr(d.clips), words: arr(d.words), fx: arr(d.fx), sfx: arr(d.sfx), style: { ...s, ...d.style, caption: { ...s.caption, ...d.style?.caption } } };
}

export class LocalStore implements Store {
  kind = 'local' as const;
  async load(id: string) { const r = await tx<{ doc: Doc } | undefined>('projects', 'readonly', (s) => s.get(id)); return r ? heal(r.doc) : null; }
  async save(id: string, doc: Doc, thumb?: string) { await tx('projects', 'readwrite', (s) => s.put({ id, title: doc.title, updated: Date.now(), thumb, doc }, id)); }
  async list(): Promise<Saved[]> { const all = await tx<(Saved & { doc: Doc })[]>('projects', 'readonly', (s) => s.getAll()); return all.map(({ id, title, updated, thumb }) => ({ id, title, updated, thumb })).sort((a, b) => b.updated - a.updated); }
  async remove(id: string) { await tx('projects', 'readwrite', (s) => s.delete(id)); await tx('blobs', 'readwrite', (s) => s.delete(IDBKeyRange.bound(`${id}/`, `${id}/\uffff`))); }
  async blob(id: string, s: Source) { return (await getBlob(`${id}/${s.id}`)) ?? null; }
  async putBlob(id: string, s: Source, b: Blob) { await putBlob(`${id}/${s.id}`, b); return undefined; }
  async styles() { return (await tx<SavedStyle[]>('styles', 'readonly', (s) => s.getAll())).map((x) => ({ ...x, isDefault: x.id === defaultStyleId() })); }
  async saveStyle(name: string, style: Style) { const id = uid(); await tx('styles', 'readwrite', (s) => s.put({ id, name, style }, id)); }
  async dropStyle(id: string) { await tx('styles', 'readwrite', (s) => s.delete(id)); }
}
const EXT: Record<string, string> = { 'video/mp4': 'mp4', 'video/quicktime': 'mov', 'video/webm': 'webm', 'video/x-matroska': 'mkv', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'audio/wav': 'wav' };
export const extOf = (b: Blob, name = '') => EXT[b.type.split(';')[0]] ?? (name.match(/\.(\w{2,4})$/)?.[1].toLowerCase() || 'mp4');

export class CloudStore implements Store {
  kind = 'cloud' as const;
  constructor(public sb: SupabaseClient, public uid: string) {}
  async load(id: string) { const { data, error } = await this.sb.from('projects').select('title,doc').eq('id', id).maybeSingle(); if (error) throw new Error('Your project could not be loaded. Check your connection.'); return data ? heal(data.doc, data.title) : null; }
  async save(id: string, doc: Doc, thumb?: string) { const { error } = await this.sb.from('projects').update({ title: doc.title, doc, ...(thumb ? { thumb } : {}), updated_at: new Date().toISOString() }).eq('id', id); if (error) throw error; }
  async create(doc: Doc) { const { data, error } = await this.sb.from('projects').insert({ title: doc.title, doc }).select('id').single(); if (error) throw new Error('The project could not be created in your account.'); return data.id as string; }
  async upload(bucket: 'media' | 'exports', path: string, b: Blob, tick?: (k: number) => void) {
    const { data, error } = await this.sb.storage.from(bucket).createSignedUploadUrl(path, { upsert: true }); if (error || !data) throw new Error('The upload could not start. Try again.');
    await new Promise<void>((ok, no) => {
      const x = new XMLHttpRequest(), f = new FormData(); f.append('cacheControl', '3600'); f.append('', b); x.open('PUT', data.signedUrl); x.setRequestHeader('x-upsert', 'true');
      x.upload.onprogress = (e) => { if (e.lengthComputable) tick?.(e.loaded / e.total); }; x.onerror = () => no(new Error('The upload was interrupted. Check your connection.'));
      x.onload = () => (x.status < 300 ? ok() : no(new Error(x.status === 413 ? 'That file is larger than your storage allows.' : 'The upload did not finish. Try again.'))); x.send(f);
    });
    return path;
  }
  async blob(id: string, s: Source, tick?: (k: number) => void) {
    const key = `${id}/${s.id}`, hit = await getBlob(key).catch(() => undefined); if (hit) return hit; if (!s.path) return null;
    const { data } = await this.sb.storage.from('media').createSignedUrl(s.path, 3600); if (!data) return null;
    const r = await fetch(data.signedUrl); if (!r.ok || !r.body) return null;
    const total = Number(r.headers.get('content-length')) || 0, parts: Uint8Array<ArrayBuffer>[] = [], rd = r.body.getReader(); let n = 0;
    for (;;) { const c = await rd.read(); if (c.done) break; parts.push(c.value as Uint8Array<ArrayBuffer>); n += c.value.length; if (total) tick?.(n / total); }
    const b = new Blob(parts, { type: r.headers.get('content-type') ?? 'video/mp4' }); await putBlob(key, b).catch(() => {}); return b;
  }
  async putBlob(id: string, s: Source, b: Blob, tick?: (k: number) => void) { await putBlob(`${id}/${s.id}`, b).catch(() => {}); return this.upload('media', `${this.uid}/${id}/${s.id}.${extOf(b, s.name)}`, b, tick); }
  async styles() { const { data } = await this.sb.from('styles').select('id,name,style').order('name'); return ((data ?? []) as SavedStyle[]).map((x) => ({ ...x, isDefault: x.id === defaultStyleId() })); }
  async saveStyle(name: string, style: Style) { const { error } = await this.sb.from('styles').insert({ name, style }); if (error) throw new Error('The style could not be saved.'); }
  async dropStyle(id: string) { await this.sb.from('styles').delete().eq('id', id); }
}
/** Copies a project made without an account, media included, into the signed-in account. */
export async function moveToAccount(id: string, doc: Doc, cloud: CloudStore, tick: (k: number) => void) {
  const local = new LocalStore(), pid = await cloud.create(doc), sources = [...doc.sources];
  for (let i = 0; i < sources.length; i++) { const b = await local.blob(id, sources[i]); if (b) sources[i] = { ...sources[i], path: await cloud.putBlob(pid, sources[i], b, (k) => tick((i + k) / sources.length)) }; }
  await cloud.save(pid, { ...doc, sources }); return pid;
}
