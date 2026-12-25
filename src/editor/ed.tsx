'use client';
import { createContext, useContext, useSyncExternalStore } from 'react';
import type { Doc } from '@/engine/types';
import type { Op } from '@/engine/ops';
import type { PlanId } from '@/lib/plans';
import { PLANS } from '@/lib/plans';
import { LOOKS } from '@/engine/looks';
import { fxById } from '@/engine/effects';
import { captionById } from '@/engine/captions';
import type { Player } from './player';
import type { Store } from './store';
import type { Strip } from './media';

export type Me = { user: { id: string; email?: string } | null; plan: PlanId; limits: { exports: number; minutes: number; messages: number; accounts: number }; usage: { exports: number; minutes: number; messages: number }; features: { accounts: boolean; transcribe: boolean; chat: boolean } };
export const guest: Me = { user: null, plan: 'free', limits: PLANS.free, usage: { exports: 0, minutes: 0, messages: 0 }, features: { accounts: false, transcribe: false, chat: false } };
export type Sel = { type: 'clip' | 'fx' | 'sfx'; id: string } | null;
export type Tab = 'chat' | 'script' | 'looks' | 'captions' | 'effects' | 'sound' | 'media';
export type Msg = { id: string; role: 'you' | 'suku'; text: string; log?: string[]; errors?: string[]; after?: Doc; busy?: boolean };

/* history */
export type Hist = { doc: Doc; past: Doc[]; future: Doc[]; key: string; at: number };
export type Act = { t: 'set'; doc: Doc; key?: string } | { t: 'patch'; f: (d: Doc) => Doc } | { t: 'reset'; doc: Doc } | { t: 'undo' } | { t: 'redo' };
export function reduce(s: Hist, a: Act): Hist {
  const now = Date.now();
  switch (a.t) {
    case 'reset': return { doc: a.doc, past: [], future: [], key: '', at: 0 };
    case 'patch': return { ...s, doc: a.f(s.doc), past: s.past.map(a.f), future: s.future.map(a.f) };
    case 'undo': return s.past.length ? { doc: s.past[s.past.length - 1], past: s.past.slice(0, -1), future: [s.doc, ...s.future], key: '', at: 0 } : s;
    case 'redo': return s.future.length ? { doc: s.future[0], past: [...s.past, s.doc], future: s.future.slice(1), key: '', at: 0 } : s;
    case 'set': {
      if (a.doc === s.doc) return s; const same = !!a.key && a.key === s.key && now - s.at < 900;
      return { doc: a.doc, past: same ? s.past : [...s.past, s.doc].slice(-120), future: [], key: a.key ?? '', at: now };
    }
  }
}

/* the playhead lives outside React state so 60 updates a second stay cheap */
export class Clock { T = 0; playing = false; private subs = new Set<() => void>(); set(T: number) { this.T = T; this.subs.forEach((f) => f()); } play(p: boolean) { this.playing = p; this.subs.forEach((f) => f()); } sub = (f: () => void) => { this.subs.add(f); return () => { this.subs.delete(f); }; }; }

export type Ed = {
  id: string; doc: Doc; getDoc: () => Doc; set: (d: Doc, key?: string) => void; run: (ops: Op[], key?: string) => { log: string[]; errors: string[]; doc: Doc }; patch: (f: (d: Doc) => Doc) => void; undo: () => void; redo: () => void;
  clock: Clock; player: Player | null; store: Store | null; me: Me; sel: Sel; pick: (s: Sel) => void; tab: Tab; go: (t: Tab, open?: boolean) => void;
  strips: Record<string, Strip>; add: (files: File[] | Blob[], o?: { insert?: boolean }) => Promise<void>; missing: string[];
  msgs: Msg[]; say: (m: Omit<Msg, 'id'>) => string; edit: (id: string, m: Partial<Msg>) => void; toast: (s: string) => void; blob: (src: string) => Promise<Blob>;
  firstCut: (look?: string) => void; openDoc: (f: File) => Promise<void>; schedule?: () => void; move?: () => void; transcribe: (src: string) => Promise<void>; words: Record<string, 'working' | 'failed' | undefined>;
};
export const EdCtx = createContext<Ed | null>(null);
export const useEd = () => { const e = useContext(EdCtx); if (!e) throw new Error('Editor context is missing'); return e; };
/** Re-renders only when the selected value changes. */
export const useClock = <T extends string | number | boolean>(f: (T: number, playing: boolean) => T): T => { const { clock } = useEd(); return useSyncExternalStore(clock.sub, () => f(clock.T, clock.playing), () => f(0, false)); };

export const isSample = (d: Doc) => d.sources.some((s) => s.id === 'sample') && !d.sources.some((s) => s.kind === 'video' && s.id !== 'sample');
/** Names of paid items in this edit. Only an export on Free is held back by them. */
export function paidItems(d: Doc): string[] {
  const out = new Set<string>(), l = LOOKS.find((x) => x.id === d.style.look);
  if (l && !l.free) out.add(`${l.name} look`);
  const c = captionById(d.style.caption.style); if (d.style.caption.on && !c.free) out.add(`${c.name} captions`);
  for (const f of d.fx) { const x = fxById(f.kind); if (x && !x.free) out.add(x.name); }
  return [...out];
}
export const clockText = (t: number, frac = true) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}${frac ? `.${Math.floor((t % 1) * 10)}` : ''}`;
export async function post<T>(url: string, body: unknown): Promise<T> {
  const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null);
  if (!r) throw new Error('You appear to be offline.'); const j = await r.json().catch(() => ({})) as T & { error?: string };
  if (!r.ok) throw Object.assign(new Error(j.error ?? 'That did not work. Try again.'), { code: (j as { code?: string }).code }); return j;
}

const P: Record<string, string> = {
  play: 'M7 5v14l12-7-12-7Z', pause: 'M8 5v14M16 5v14', undo: 'M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3', redo: 'm15 14 5-5-5-5M20 9H10a6 6 0 0 0 0 12h3', split: 'M12 3v18M8 8 4 12l4 4M16 8l4 4-4 4', trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13',
  chat: 'M4 5h16v11H9l-5 4V5Z', script: 'M4 6h16M4 11h16M4 16h9', looks: 'M4 4h7v9H4zM13 11h7v9h-7zM13 4h7v4h-7zM4 16h7v4H4z', captions: 'M3 6h18v12H3zM7 14h4M13 14h4M7 10.5h2M11 10.5h6', effects: 'M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M18 6l-2.5 2.5M8.5 15.5 6 18', sound: 'M4 10v4M8 6v12M12 9v6M16 4v16M20 10v4', media: 'M3 6h12v12H3zM15 10l6-3v10l-6-3',
  up: 'M12 19V5M6 11l6-6 6 6', down: 'M12 5v14M6 13l6 6 6-6', left: 'm15 6-6 6 6 6', right: 'm9 6 6 6-6 6', plus: 'M12 5v14M5 12h14', x: 'M6 6l12 12M18 6 6 18', mic: 'M12 3a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3ZM5 11a7 7 0 0 0 14 0M12 18v3', cam: 'M3 7h4l2-3h6l2 3h4v13H3zM12 17a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z', check: 'm5 12 5 5 9-11', clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM12 7v5l3 2', key: 'm12 3 2.6 5.8 6.4.7-4.8 4.2 1.4 6.3L12 16.8 6.4 20l1.4-6.3L3 9.5l6.4-.7L12 3Z',
};
export const Icon = ({ n, s = 20, fill }: { n: keyof typeof P | string; s?: number; fill?: boolean }) => <svg width={s} height={s} viewBox="0 0 24 24" fill={fill ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={P[n]} /></svg>;
export const Paid = () => <span className="ed-tag">Creator</span>;
