import { work, type MixMsg } from './mixcore';
self.onmessage = (e: MessageEvent<MixMsg>) => {
  const send = self.postMessage.bind(self) as (m: unknown, t?: Transferable[]) => void;
  try {
    const out = work(e.data);
    send({ id: e.data.id, out }, out instanceof ArrayBuffer ? [out] : out ? [out.l.buffer as ArrayBuffer, out.r.buffer as ArrayBuffer] : []);
  } catch (err) { send({ id: e.data.id, error: String(err) }); }
};
