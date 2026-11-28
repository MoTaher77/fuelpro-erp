/* Secrets for the desktop and phone editions (WebCrypto: Tauri's and Android's web views, and Node for tests).
   Passwords: PBKDF2-SHA256, 310 000 rounds, 16-byte salt — "pbkdf2$<rounds>$<salt b64>$<hash b64>". A v1 scrypt hash
   cannot be checked here (WebCrypto has no scrypt): a database moved from v1 is for the server edition.
   TOTP keys are kept as plain base32 ('p:'): the database never leaves the device. */
import type { Secrets } from '@fuelpro/core';

const sub = () => globalThis.crypto.subtle;
const b64 = (u: Uint8Array) => { let s = ''; for (const b of u) s += String.fromCharCode(b); return btoa(s); };
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const ROUNDS = 310_000;
async function pbkdf2(pw: string, salt: Uint8Array, rounds: number) {
  const k = await sub().importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveBits']);
  return new Uint8Array(await sub().deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: salt as BufferSource, iterations: rounds }, k, 256));
}
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const enc32 = (buf: Uint8Array) => { let bits = 0, val = 0, out = ''; for (const b of buf) { val = ((val << 8) | b) & 0xffff; bits += 8; while (bits >= 5) { out += B32[(val >>> (bits - 5)) & 31]; bits -= 5; } } if (bits > 0) out += B32[(val << (5 - bits)) & 31]; return out; };
const dec32 = (str: string) => { const s = str.toUpperCase().replace(/[\s=-]/g, ''); let bits = 0, val = 0; const out: number[] = []; for (const ch of s) { const i = B32.indexOf(ch); if (i < 0) throw new Error('bad base32'); val = ((val << 5) | i) & 0xffff; bits += 5; if (bits >= 8) { out.push((val >>> (bits - 8)) & 255); bits -= 8; } } return Uint8Array.from(out); };

export const webSecrets: Secrets = {
  async hashPassword(pw) {
    const salt = globalThis.crypto.getRandomValues(new Uint8Array(16));
    return `pbkdf2$${ROUNDS}$${b64(salt)}$${b64(await pbkdf2(pw, salt, ROUNDS))}`;
  },
  async verifyPassword(pw, stored) {
    try {
      const [alg, rounds, salt, hash] = stored.split('$');
      if (alg !== 'pbkdf2') return false;
      const h = await pbkdf2(pw, unb64(salt), Number(rounds)), want = unb64(hash);
      if (h.length !== want.length) return false;
      let d = 0; for (let i = 0; i < h.length; i++) d |= h[i] ^ want[i];
      return d === 0;
    } catch { return false; }
  },
  randomBytes: (n) => globalThis.crypto.getRandomValues(new Uint8Array(n)),
  async sha256Hex(t) { return [...new Uint8Array(await sub().digest('SHA-256', new TextEncoder().encode(t)))].map((b) => b.toString(16).padStart(2, '0')).join(''); },
  async hmacSha1(key, msg) {
    const k = await sub().importKey('raw', key as BufferSource, { name: 'HMAC', hash: 'SHA-1' }, false, ['sign']);
    return new Uint8Array(await sub().sign('HMAC', k, msg as BufferSource));
  },
  seal: async (key) => 'p:' + enc32(key),
  async unseal(s) { if (s.startsWith('p:')) return dec32(s.slice(2)); throw new Error('This 2FA key was sealed on a server and cannot be read here'); }
};
