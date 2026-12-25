/** Prices and limits live here only. Amounts are in whole units (dollars, shillings). */
export type PlanId = 'free' | 'creator' | 'studio';
export type Plan = { id: PlanId; name: string; usd: number; kes: number; pitch: string; exports: number; minutes: number; messages: number; accounts: number; watermark: boolean; points: string[] };
export const PLANS: Record<PlanId, Plan> = {
  free: { id: 'free', name: 'Free', usd: 0, kes: 0, pitch: 'Try the whole editor.', exports: 3, minutes: 10, messages: 20, accounts: 0, watermark: true,
    points: ['3 downloads a month, with a small Suku mark', '10 minutes of transcription', '20 chat edits', 'Free looks, captions and effects'] },
  creator: { id: 'creator', name: 'Creator', usd: 12, kes: 1500, pitch: 'For people who post every week.', exports: 40, minutes: 120, messages: 400, accounts: 2, watermark: false,
    points: ['40 downloads a month, no mark', '120 minutes of transcription', '400 chat edits', 'Every look, caption style and effect', 'Post to 2 connected accounts'] },
  studio: { id: 'studio', name: 'Studio', usd: 29, kes: 3700, pitch: 'For teams and daily posters.', exports: 1000, minutes: 600, messages: 2000, accounts: 12, watermark: false,
    points: ['1,000 downloads a month, no mark', '600 minutes of transcription', '2,000 chat edits', 'Post to 12 connected accounts', 'Edit through the Claude connector'] },
};
export const PASS_DAYS = 30;
