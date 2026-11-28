/* Secrets for the server edition (Node): scrypt password hashes in the v1 format (src/auth.js), so passwords moved from
   v1 keep working; TOTP keys sealed with AES-256-GCM under APP_SECRET exactly as v1 (src/totp.js). Also verifies the
   PBKDF2 hashes the desktop and phone editions write. */
import crypto from 'node:crypto';
import type { Secrets } from '@fuelpro/core';
import { webSecrets } from './secrets-web.ts';

const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const enc32 = (buf: Uint8Array) => { let bits = 0, val = 0, out = ''; for (const b of buf) { val = ((val << 8) | b) & 0xffff; bits += 8; while (bits >= 5) { out += B32[(val >>> (bits - 5)) & 31]; bits -= 5; } } if (bits > 0) out += B32[(val << (5 - bits)) & 31]; return out; };
const dec32 = (str: string) => { const s = str.toUpperCase().replace(/[\s=-]/g, ''); let bits = 0, val = 0; const out: number[] = []; for (const ch of s) { const i = B32.indexOf(ch); if (i < 0) throw new Error('bad base32'); val = ((val << 5) | i) & 0xffff; bits += 5; if (bits >= 8) { out.push((val >>> (bits - 8)) & 255); bits -= 8; } } return Buffer.from(out); };
const sealKey = () => { const s = process.env.APP_SECRET; return s ? crypto.createHash('sha256').update('fuelpro-totp:' + s).digest() : null; };
const scrypt = (pw: string, salt: Buffer, n: number, r: number, p: number) =>
  new Promise<Buffer>((ok, no) => crypto.scrypt(pw, salt, 64, { N: n, r, p, maxmem: 64 * 1024 * 1024 }, (e, k) => (e ? no(e) : ok(k))));

export const nodeSecrets: Secrets = {
  async hashPassword(pw) {
    const salt = crypto.randomBytes(16), N = 16384, r = 8, p = 1;
    return `scrypt$${N}$${r}$${p}$${salt.toString('base64')}$${(await scrypt(pw, salt, N, r, p)).toString('base64')}`;
  },
  async verifyPassword(pw, stored) {
    try {
      if (stored.startsWith('pbkdf2$')) return webSecrets.verifyPassword(pw, stored);
      const [alg, N, r, p, salt, hash] = stored.split('$');
      if (alg !== 'scrypt') return false;
      const h = await scrypt(pw, Buffer.from(salt, 'base64'), +N, +r, +p), want = Buffer.from(hash, 'base64');
      return want.length === h.length && crypto.timingSafeEqual(want, h);
    } catch { return false; }
  },
  randomBytes: (n) => new Uint8Array(crypto.randomBytes(n)),
  sha256Hex: async (t) => crypto.createHash('sha256').update(t).digest('hex'),
  hmacSha1: async (key, msg) => new Uint8Array(crypto.createHmac('sha1', key).update(msg).digest()),
  async seal(key) {
    const k = sealKey(); if (!k) return 'p:' + enc32(key);
    const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', k, iv);
    const ct = Buffer.concat([c.update(key), c.final()]);
    return 'g:' + Buffer.concat([iv, c.getAuthTag(), ct]).toString('base64');
  },
  async unseal(s) {
    if (s.startsWith('p:')) return new Uint8Array(dec32(s.slice(2)));
    if (s.startsWith('g:')) {
      const k = sealKey(); if (!k) throw new Error('APP_SECRET is required to read 2FA secrets');
      const raw = Buffer.from(s.slice(2), 'base64'), d = crypto.createDecipheriv('aes-256-gcm', k, raw.subarray(0, 12));
      d.setAuthTag(raw.subarray(12, 28)); return new Uint8Array(Buffer.concat([d.update(raw.subarray(28)), d.final()]));
    }
    throw new Error('unknown secret format');
  }
};
