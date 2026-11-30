/* The desktop and phone editions: the core runs in the app itself on a local SQLite file, fully offline.
   Sign-in (phase 7): local users with passwords (PBKDF2 through WebCrypto, ADR-37). The session token lives in memory
   only, so closing the app signs out; nothing secret is written outside the database. */
import { api, auth, setup, type Ctx } from '@fuelpro/core';
import type { Backend } from '@fuelpro/ui';

export function localBackend(open: () => Promise<Ctx>, mode: 'desktop' | 'phone'): Backend {
  let ctxP: Promise<Ctx> | null = null, token: string | null = null;
  const ctx = () => (ctxP ||= open());
  const ua = mode === 'desktop' ? 'FuelPro desktop' : 'FuelPro phone';
  // errors cross into the UI as plain objects, exactly as the server edition sends them
  const wrap = async <T>(f: () => Promise<T>): Promise<T> => {
    try { return await f(); } catch (e) { const { status, body } = api.errorBody(e); if (status === 500) { console.error(e); /* local editions only: the person is on their own device, so show the cause instead of the bare «Unexpected error» */ throw { status, ...body.error, message: `${body.error.message}: ${e instanceof Error ? e.message : String(e)}` }; } throw { status, ...body.error }; }
  };
  return {
    mode,
    state: () => wrap(async () => {
      const c = await ctx(), set_up = !!(await setup.firstOwner(c));
      let signed_in = false; if (set_up && token) { try { await auth.loadSession(c, token); signed_in = true; } catch { token = null; } }
      return { set_up, signed_in };
    }),
    login: (b) => wrap(async () => { token = (await auth.login(await ctx(), b, null, ua)).token; }),
    logout: () => wrap(async () => { await auth.logout(await ctx(), token, null, ua); token = null; }),
    firstRun: (b) => wrap(async () => {
      const c = await ctx(); await setup.firstRun(c, b);
      token = (await auth.login(c, { email: b.email, password: b.password }, null, ua)).token;
    }),
    call: <T>(method: string, path: string, body?: unknown, query?: Record<string, string>) => wrap(async () => {
      const c = await ctx(), user = await auth.loadSession(c, token);
      return (await api.call(c, user, method, path, body, query)) as T;
    })
  };
}
