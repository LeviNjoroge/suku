import 'server-only';
import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

const key = () => {
  const k = process.env.TOKEN_KEY;
  if (!k) throw new Error('TOKEN_KEY is not set');
  const raw = Buffer.from(k, 'base64');
  return raw.length === 32 ? raw : createHash('sha256').update(k).digest();
};
export function seal(text: string) {
  const iv = randomBytes(12), c = createCipheriv('aes-256-gcm', key(), iv);
  const out = Buffer.concat([c.update(text, 'utf8'), c.final()]);
  return `v1.${Buffer.concat([iv, c.getAuthTag(), out]).toString('base64url')}`;
}
export function open(sealed: string) {
  const b = Buffer.from(sealed.replace(/^v1\./, ''), 'base64url');
  const d = createDecipheriv('aes-256-gcm', key(), b.subarray(0, 12));
  d.setAuthTag(b.subarray(12, 28));
  return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8');
}
export const same = (a: string, b: string) => { const x = createHash('sha256').update(a).digest(), y = createHash('sha256').update(b).digest(); return timingSafeEqual(x, y); };
export const hmac = (algo: 'sha256' | 'sha512', secret: string, text: string | Buffer) => createHmac(algo, secret).update(text).digest('hex');
export const sha256 = (t: string) => createHash('sha256').update(t).digest('hex');
export const random = (n = 32) => randomBytes(n).toString('base64url');
export const cronAllowed = (req: Request) => { const s = process.env.CRON_SECRET, got = req.headers.get('x-cron-secret') ?? req.headers.get('authorization')?.replace(/^Bearer /, ''); return !!(s && got && same(s, got)); };
