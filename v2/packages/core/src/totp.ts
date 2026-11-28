/* RFC 6238 TOTP (HMAC-SHA1, 6 digits, 30 s) and recovery codes — v1 src/totp.js over the Secrets of the run mode,
   so a key set up in v1 keeps working after the move. */
import type { Secrets } from './ctx.ts';

const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
export function b32encode(buf: Uint8Array): string {
  let bits = 0, val = 0, out = '';
  for (const b of buf) { val = ((val << 8) | b) & 0xffff; bits += 8; while (bits >= 5) { out += B32[(val >>> (bits - 5)) & 31]; bits -= 5; } }
  if (bits > 0) out += B32[(val << (5 - bits)) & 31];
  return out;
}
export function b32decode(str: string): Uint8Array {
  const s = String(str).toUpperCase().replace(/[\s=-]/g, ''); let bits = 0, val = 0; const out: number[] = [];
  for (const ch of s) { const i = B32.indexOf(ch); if (i < 0) throw new Error('bad base32'); val = ((val << 5) | i) & 0xffff; bits += 5; if (bits >= 8) { out.push((val >>> (bits - 8)) & 255); bits -= 8; } }
  return Uint8Array.from(out);
}
export const STEP_MS = 30_000;
export async function hotp(sec: Secrets, key: Uint8Array, counter: number, digits = 6): Promise<string> {
  const c = new Uint8Array(8); new DataView(c.buffer).setBigUint64(0, BigInt(counter));
  const mac = await sec.hmacSha1(key, c);
  const o = mac[mac.length - 1] & 15;
  const n = ((mac[o] & 0x7f) << 24) | (mac[o + 1] << 16) | (mac[o + 2] << 8) | mac[o + 3];
  return String(n % 10 ** digits).padStart(digits, '0');
}
export const stepAt = (ms: number) => Math.floor(ms / STEP_MS);
const same = (a: string, b: string) => { if (a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; };
/** The matched time step, or null. One step of clock drift each way; never a step <= lastStep (replay). */
export async function verifyTotp(sec: Secrets, key: Uint8Array, code: string, lastStep = 0, ms = Date.now()): Promise<number | null> {
  if (!/^\d{6}$/.test(String(code))) return null;
  const now = stepAt(ms); let hit: number | null = null;
  for (const s of [now - 1, now, now + 1]) {     // all three are checked so the time taken does not tell which matched
    const ok = same(await hotp(sec, key, s), String(code));
    if (ok && s > lastStep && hit === null) hit = s;
  }
  return hit;
}
export const normCode = (c: unknown) => String(c || '').toUpperCase().replace(/[^A-Z2-7]/g, '');
export const hashCode = (sec: Secrets, c: unknown) => sec.sha256Hex('rc:' + normCode(c));
export function newRecoveryCodes(sec: Secrets, n = 10): string[] {
  return Array.from({ length: n }, () => { const s = b32encode(sec.randomBytes(7)).slice(0, 10); return s.slice(0, 5) + '-' + s.slice(5); });
}
