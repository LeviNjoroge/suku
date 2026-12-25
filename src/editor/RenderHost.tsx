'use client';
import { useEffect, useState } from 'react';
import { exportVideo } from './export';
import { readVoice } from './media';
import { Mixer } from './mixer';
import { heal } from './store';
type Job = { doc: unknown; urls: Record<string, string>; watermark?: boolean; uploadUrl?: string };
declare global { interface Window { __suku?: { render(j: Job): Promise<{ bytes: number; base64?: string }>; progress: number } } }
/** The render worker opens this page and calls window.__suku.render. */
export default function RenderHost() {
  const [on, setOn] = useState(false);
  useEffect(() => {
    window.__suku = { progress: 0, async render(j) {
      const doc = heal(j.doc), mixer = new Mixer(), blobs = new Map<string, Blob>(), used = new Set(doc.clips.map((c) => c.src));
      const get = async (s: string) => { const hit = blobs.get(s); if (hit) return hit; const u = j.urls[s]; if (!u) throw new Error(`No file was given for ${s}.`); const r = await fetch(u); if (!r.ok) throw new Error(`A take could not be fetched (${r.status}).`); const b = await r.blob(); blobs.set(s, b); return b; };
      try {
        for (const s of doc.sources) if (s.kind === 'video' && used.has(s.id)) { const v = await readVoice(await get(s.id), s.dur); if (v) await mixer.voice(s.id, v); }
        const out = await exportVideo({ doc, blob: get, mix: () => mixer.mix(doc), watermark: !!j.watermark, onProgress: (k) => { window.__suku!.progress = k; } });
        if (j.uploadUrl) { const r = await fetch(j.uploadUrl, { method: 'PUT', headers: { 'content-type': out.blob.type }, body: out.blob }); if (!r.ok) throw new Error(`The upload failed (${r.status}).`); return { bytes: out.blob.size }; }
        const a = new Uint8Array(await out.blob.arrayBuffer()); let s = ''; for (let i = 0; i < a.length; i += 32768) s += String.fromCharCode(...a.subarray(i, i + 32768)); return { bytes: a.length, base64: btoa(s) };
      } finally { mixer.close(); }
    } }; setOn(true); return () => { delete window.__suku; };
  }, []);
  return <p id="render-ready" data-ready={on}>{on ? 'Ready' : 'Loading'}</p>;
}
