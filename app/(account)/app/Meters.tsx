import { PLANS } from '@/lib/plans';
import type { State } from '@/server/usage';
export function Meters({ state }: { state: State }) {
  const p = PLANS[state.plan], n = (x: number) => x.toLocaleString('en', { maximumFractionDigits: 1 });
  const rows = [['Downloads', state.usage.exports, p.exports], ['Minutes transcribed', state.usage.minutes, p.minutes], ['Chat edits', state.usage.messages, p.messages]] as const;
  return <div className="acc-meters" aria-label="Used this month">{rows.map(([name, used, max]) => (
    <div className="acc-meter" key={name}><p><span>{name}</span><span>{n(used)} of {n(max)}</span></p><div className={`acc-bar${used >= max ? ' full' : ''}`}><i style={{ width: `${Math.min(100, (used / max) * 100)}%` }} /></div></div>))}</div>;
}
