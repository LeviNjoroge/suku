'use client';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { emptyDoc, type Doc } from '@/engine/types';
import { supabaseBrowser } from '@/lib/supabase/client';
import { Mark } from '@/ui/Logo';

export type Project = { id: string; title: string; thumb: string | null; updated_at: string };
const day = (s: string) => new Date(s).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
export function Projects({ initial, children }: { initial: Project[]; children: React.ReactNode }) {
  const [list, setList] = useState(initial), [menu, setMenu] = useState<string | null>(null), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const router = useRouter();
  useEffect(() => {
    if (!menu) return;
    const shut = (e: Event) => { if (e instanceof KeyboardEvent ? e.key === 'Escape' : !(e.target as Element).closest('.acc-card')) setMenu(null); };
    addEventListener('keydown', shut); addEventListener('pointerdown', shut);
    return () => { removeEventListener('keydown', shut); removeEventListener('pointerdown', shut); };
  }, [menu]);
  const run = async (fn: (db: NonNullable<ReturnType<typeof supabaseBrowser>>) => Promise<void>, sorry: string) => {
    const db = supabaseBrowser(); if (!db) return;
    setBusy(true); setError(''); setMenu(null);
    try { await fn(db); } catch { setError(sorry); }
    setBusy(false);
  };
  const create = () => run(async (db) => {
    const { data, error } = await db.from('projects').insert({ title: 'Untitled video', doc: emptyDoc() }).select('id').single();
    if (error) throw error; router.push(`/edit/${data.id}`);
  }, 'We could not start a new video. Try again.');
  const rename = (p: Project) => { const title = prompt('Name this video', p.title)?.trim().slice(0, 200); if (!title || title === p.title) return;
    run(async (db) => {
      const { data, error } = await db.from('projects').select('doc').eq('id', p.id).single(); if (error) throw error;
      const r = await db.from('projects').update({ title, doc: { ...(data.doc as Doc), title } }).eq('id', p.id); if (r.error) throw r.error;
      setList((l) => l.map((x) => (x.id === p.id ? { ...x, title } : x)));
    }, 'We could not rename that video.'); };
  // Footage is stored per project, so a copy gets its own files and survives deleting the original.
  const duplicate = (p: Project) => run(async (db) => {
    const { data, error } = await db.from('projects').select('user_id,doc,thumb').eq('id', p.id).single(); if (error) throw error;
    const id = crypto.randomUUID(), doc = data.doc as Doc, title = `${p.title} copy`.slice(0, 200);
    const sources = await Promise.all((doc.sources ?? []).map(async (s) => {
      if (!s.path) return s;
      const to = s.path.replace(`/${p.id}/`, `/${id}/`); if (to === s.path) return s;
      const c = await db.storage.from('media').copy(s.path, to); if (c.error) throw c.error;
      return { ...s, path: to };
    }));
    const r = await db.from('projects').insert({ id, title, thumb: data.thumb, doc: { ...doc, title, sources } }).select('id,title,thumb,updated_at').single(); if (r.error) throw r.error;
    setList((l) => [r.data as Project, ...l]);
  }, 'We could not copy that video. Its footage may have been cleared.');
  const remove = (p: Project) => { if (!confirm(`Delete "${p.title}" and its footage? This cannot be undone.`)) return;
    run(async (db) => {
      const { data, error } = await db.from('projects').delete().eq('id', p.id).select('user_id').single(); if (error) throw error;
      setList((l) => l.filter((x) => x.id !== p.id));
      const dir = `${data.user_id}/${p.id}`, files = await db.storage.from('media').list(dir, { limit: 1000 });
      if (files.data?.length) await db.storage.from('media').remove(files.data.map((f) => `${dir}/${f.name}`));
    }, 'We could not delete that video.'); };
  return (<>
    <div className="acc-head"><h1>Your videos</h1>{list.length > 0 && <button className="btn" onClick={create} disabled={busy}>New video</button>}</div>
    {children}
    {error && <p className="acc-note bad" role="alert">{error}</p>}
    {!list.length ? (
      <div className="acc-empty"><h2>Nothing here yet</h2><p>Bring a clip of someone talking. Suku transcribes it, and you cut the video by cutting the words.</p><button className="btn" onClick={create} disabled={busy}>New video</button></div>
    ) : (
      <ul className="acc-grid" aria-busy={busy}>{list.map((p) => (
        <li className="acc-card" key={p.id}>
          <a href={`/edit/${p.id}`}><span className="acc-thumb">{p.thumb && /^(data:image\/|https:)/.test(p.thumb) ? <img src={p.thumb} alt="" loading="lazy" /> : <Mark size={36} />}</span>
            <p className="acc-name">{p.title}</p><p className="acc-dim">Edited {day(p.updated_at)}</p></a>
          <button className="acc-more" aria-label={`More for ${p.title}`} aria-expanded={menu === p.id} onClick={() => setMenu(menu === p.id ? null : p.id)}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden="true"><circle cx="5" cy="12" r="1.5" /><circle cx="12" cy="12" r="1.5" /><circle cx="19" cy="12" r="1.5" /></svg></button>
          {menu === p.id && <div className="acc-menu"><button onClick={() => rename(p)}>Rename</button><button onClick={() => duplicate(p)}>Duplicate</button><button className="danger" onClick={() => remove(p)}>Delete</button></div>}
        </li>))}</ul>)}
  </>);
}
