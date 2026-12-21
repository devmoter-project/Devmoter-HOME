import { mkdtempSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { AuditLog } from '../src/audit.ts';
import { MockEngine } from '../src/engines/mock.ts';
import { createApp } from '../src/http.ts';
import { UnconfiguredSecurityAgent } from '../src/policy/security.ts';
import { RunSupervisor } from '../src/runs.ts';
import { SettingsStore } from '../src/settings.ts';

const TOKEN = 'test-token-abcdefghijklmnopqrstuvwxyz012345';

let base = '';
let close = () => {};

async function boot(opts: { sessionTtlMs?: number; sessionMaxCount?: number } = {}) {
  const engine = new MockEngine(5);
  const security = new UnconfiguredSecurityAgent();
  const audit = new AuditLog(null);
  const dir = mkdtempSync(join(tmpdir(), 'dm-agent-session-'));
  const allowedHosts: string[] = [];
  const server = createApp({
    engine,
    security,
    audit,
    runs: new RunSupervisor(engine, security, audit, async () => {}),
    settings: new SettingsStore(dir),
    accessToken: TOKEN,
    allowedHosts,
    staticDir: null,
    ...opts,
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const port = (server.address() as AddressInfo).port;
  allowedHosts.push(`127.0.0.1:${port}`);
  base = `http://127.0.0.1:${port}`;
  close = () => server.close();
}

async function login(headers: Record<string, string> = {}) {
  const res = await fetch(`${base}/api/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify({ token: TOKEN }),
  });
  const setCookie = res.headers.get('set-cookie') ?? '';
  const cookie = setCookie.split(';')[0];
  return { res, setCookie, cookie };
}

async function authStatus(cookie: string) {
  const res = await fetch(`${base}/api/auth/status`, { headers: { cookie } });
  return (await res.json()) as { authenticated: boolean };
}

afterEach(() => close());

describe('agent login sessions (#543)', () => {
  it('sets Max-Age on cookie and adds Secure only for HTTPS requests', async () => {
    await boot({ sessionTtlMs: 60_000 });
    const httpLogin = await login();
    expect(httpLogin.res.status).toBe(200);
    expect(httpLogin.setCookie).toContain('Max-Age=60');
    expect(httpLogin.setCookie).not.toContain('Secure');

    const httpsLogin = await login({ 'x-forwarded-proto': 'https' });
    expect(httpsLogin.res.status).toBe(200);
    expect(httpsLogin.setCookie).toContain('Max-Age=60');
    expect(httpsLogin.setCookie).toContain('Secure');
  });

  it('expires sessions after TTL', async () => {
    await boot({ sessionTtlMs: 40 });
    const { cookie } = await login();
    expect((await authStatus(cookie)).authenticated).toBe(true);
    await new Promise((r) => setTimeout(r, 60));
    expect((await authStatus(cookie)).authenticated).toBe(false);
  });

  it('evicts the oldest session when sessionMaxCount is reached', async () => {
    await boot({ sessionMaxCount: 2 });
    const s1 = await login();
    const s2 = await login();
    expect((await authStatus(s1.cookie)).authenticated).toBe(true);
    expect((await authStatus(s2.cookie)).authenticated).toBe(true);

    const s3 = await login();
    expect((await authStatus(s1.cookie)).authenticated).toBe(false);
    expect((await authStatus(s2.cookie)).authenticated).toBe(true);
    expect((await authStatus(s3.cookie)).authenticated).toBe(true);
  });
});
