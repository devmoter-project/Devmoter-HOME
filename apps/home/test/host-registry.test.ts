import { test, after } from "node:test";
import assert from "node:assert/strict";
import { createServer, request, type Server } from "node:http";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { builtinModules, createModuleRegistry } from "@devmoter/module-registry";
import { HOST_APPROVAL_TTL_MS, type HomeHostRecord } from "@devmoter/contracts";
import { createHomeApi } from "../server/api.ts";
import type { AuthFetcher } from "../server/home-auth.ts";
import { HostRegistry } from "../server/host-registry.ts";

const root = mkdtempSync(path.join(tmpdir(), "home-hosts-"));
const tokenFile = path.join(root, "api-token");
const hostsFile = path.join(root, "hosts.json");
const API = "0123456789abcdef0123456789abcdef";
writeFileSync(tokenFile, API);
const TOKEN = `dsasess_${"a".repeat(64)}`;
const DEVICE = "home-xxxxxxxxxxxxxxxxxxxxxx";
const COOKIE = `devmoter_home_session=${TOKEN}; devmoter_home_device=${DEVICE}`;
const ORIGIN_A = "https://pc-a.example.ts.net";
const ORIGIN_A2 = "https://pc-a2.example.ts.net";
const ORIGIN_B = "https://pc-b.example.ts.net";
const REF_A = { scheme: "vault", reference: "vault:hosts/pc-a/credential" } as const;
const REF_B = { scheme: "vault", reference: "vault:hosts/pc-b/credential" } as const;
const P = "/api/home/v1";

const clock = { now: Date.parse("2026-12-20T00:00:00.000Z") };
let sessionUser = "owner";
let sessionCurrent = true;
let sessionSuspicious = false;
let sessionCheckBudget: number | null = null;

const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

const agent: AuthFetcher = async (url, init) => {
  if (init.headers.authorization !== `Bearer ${API}`) return reply(401, { error: "unauthorized" });
  if (url.pathname === "/v1/auth/session") {
    if (init.headers["x-devmoter-session"] !== TOKEN) return reply(401, { error: "session-invalid" });
    const budget = sessionCheckBudget;
    if (budget !== null) {
      if (budget <= 0) return reply(401, { error: "session-invalid" });
      sessionCheckBudget = budget - 1;
    }
    return reply(200, {
      session: {
        id: "ses_owner",
        user: sessionUser,
        method: "password",
        mfa: false,
        device_id: DEVICE,
        issued_at: 1_800_000_000_000,
        expires_at: clock.now + 3_600_000,
        last_seen: 1_800_000_000_000,
        state: "active",
        current: sessionCurrent,
        ...(sessionSuspicious ? { suspicious: "after_failed_logins" } : {}),
      },
      failed_logins_24h: 0,
    });
  }
  return reply(404, { error: "not-found" });
};

const hostRegistry = new HostRegistry({ file: hostsFile, now: () => new Date(clock.now) });
const api = createHomeApi({
  root,
  version: "0.1.0",
  registry: createModuleRegistry(builtinModules),
  env: {
    DEVMOTER_HOME_AUTH: "required",
    DEVMOTER_HOME_SECURITY_URL: "http://127.0.0.1:8795",
    DEVMOTER_HOME_SECURITY_TOKEN_FILE: tokenFile,
    DEVMOTER_HOME_HOSTS_FILE: hostsFile,
  },
  bind: { host: "127.0.0.1", port: 0 },
  hosts: hostRegistry,
  authFetch: agent,
  now: () => new Date(clock.now),
});
const server: Server = createServer((req, res) => void api.handle(req, res));
await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
const port = (server.address() as { port: number }).port;
after(() => server.close());

interface ApiResult {
  status: number;
  json: Record<string, unknown>;
  text: string;
}

function call(method: string, pathname: string, opts: { cookie?: string; body?: unknown; origin?: string; type?: string } = {}): Promise<ApiResult> {
  return new Promise((resolve, reject) => {
    const headers: Record<string, string> = { host: `127.0.0.1:${port}` };
    if (opts.cookie !== undefined) headers.cookie = opts.cookie;
    if (opts.body !== undefined) {
      headers["content-type"] = opts.type ?? "application/json";
      headers.origin = opts.origin ?? `http://127.0.0.1:${port}`;
    }
    const req = request({ host: "127.0.0.1", port, method, path: pathname, headers }, (res) => {
      let body = "";
      res.on("data", (chunk) => (body += chunk));
      res.on("end", () => resolve({ status: res.statusCode ?? 0, json: body ? JSON.parse(body) as Record<string, unknown> : {}, text: body }));
    });
    req.on("error", reject);
    req.end(opts.body === undefined ? undefined : JSON.stringify(opts.body));
  });
}

const hostOf = (result: ApiResult) => result.json.host as HomeHostRecord;
const hostsOf = (result: ApiResult) => result.json.hosts as HomeHostRecord[];
const approvalIdOf = (result: ApiResult) => result.json.approvalId as string;

test("owner registers, approves, changes and revokes hosts with fail-closed trust checks", async () => {
  assert.equal((await call("GET", `${P}/hosts`)).status, 401);
  const empty = await call("GET", `${P}/hosts`, { cookie: COOKIE });
  assert.equal(empty.status, 200);
  assert.deepEqual(hostsOf(empty), []);

  const invalid = await call("POST", `${P}/hosts`, {
    cookie: COOKIE,
    body: { displayName: "Bad", endpoints: ["http://pc.example.ts.net"], credentialRef: REF_A, reason: "bad" },
  });
  assert.equal(invalid.status, 400);
  assert.equal(invalid.json.error, "invalid-request");
  const extra = await call("POST", `${P}/hosts`, {
    cookie: COOKIE,
    body: { displayName: "Bad", endpoints: [ORIGIN_A], credentialRef: REF_A, reason: "bad", token: "leaked" },
  });
  assert.equal(extra.status, 400);

  const createdA = await call("POST", `${P}/hosts`, {
    cookie: COOKIE,
    body: { displayName: "PC", endpoints: [ORIGIN_A], credentialRef: REF_A, reason: "first host" },
  });
  assert.equal(createdA.status, 201);
  const hostA = hostOf(createdA);
  const approvalA = approvalIdOf(createdA);
  assert.match(hostA.hostId, /^host-[0-9a-f]{32}$/);
  assert.equal(hostA.owner, "owner");
  assert.equal(hostA.trustState, "pending-approval");
  assert.deepEqual(hostA.endpoints, []);
  assert.equal(hostA.pendingChange?.kind, "register");
  assert.match(approvalA, /^approval-[0-9a-f]{32}$/);
  assert.equal(createdA.text.includes(TOKEN), false);
  assert.equal(createdA.text.includes(API), false);
  const stored = JSON.parse(readFileSync(hostsFile, "utf8")) as { hosts: HomeHostRecord[] };
  assert.equal(stored.hosts.length, 1);
  assert.equal(stored.hosts.some((host) => host.hostId === hostA.hostId), true);
  assert.equal(readFileSync(hostsFile, "utf8").includes(API), false);
  assert.equal(readFileSync(hostsFile, "utf8").includes(TOKEN), false);

  const presentationA = { hostId: hostA.hostId, owner: "owner", origin: ORIGIN_A, credentialRef: REF_A };
  const freshRegistry = new HostRegistry({ file: hostsFile, now: () => new Date(clock.now) });
  assert.deepEqual(freshRegistry.evaluateTrust(presentationA), { trusted: false, reason: "unapproved" });

  const createdB = await call("POST", `${P}/hosts`, {
    cookie: COOKIE,
    body: { displayName: "PC", endpoints: [ORIGIN_B], credentialRef: REF_B, reason: "same display name" },
  });
  assert.equal(createdB.status, 201);
  const hostB = hostOf(createdB);
  assert.notEqual(hostB.hostId, hostA.hostId);
  const conflict = await call("POST", `${P}/hosts`, {
    cookie: COOKIE,
    body: { displayName: "PC again", endpoints: [ORIGIN_A2], credentialRef: REF_A, reason: "duplicate ref" },
  });
  assert.equal(conflict.status, 409);
  assert.equal(conflict.json.error, "credential-ref-in-use");

  assert.equal((await call("POST", `${P}/hosts/${hostA.hostId}/approve`, { cookie: COOKIE, body: { approvalId: approvalA, confirm: false } })).status, 400);
  assert.equal((await call("POST", `${P}/hosts/${hostA.hostId}/approve`, { cookie: COOKIE, body: { approvalId: `approval-${"f".repeat(32)}`, confirm: true } })).status, 409);
  const approvedA = await call("POST", `${P}/hosts/${hostA.hostId}/approve`, { cookie: COOKIE, body: { approvalId: approvalA, confirm: true } });
  assert.equal(approvedA.status, 200);
  assert.equal(hostOf(approvedA).trustState, "approved");
  assert.equal(hostOf(approvedA).endpoints.length, 1);
  assert.equal(hostOf(approvedA).endpoints[0]?.origin, ORIGIN_A);
  assert.equal(hostOf(approvedA).approval?.approvedBy, "owner");
  assert.equal(hostOf(approvedA).approval?.approvedAt, new Date(clock.now).toISOString());

  assert.deepEqual(hostRegistry.evaluateTrust(presentationA), { trusted: true, reason: "trusted" });
  assert.deepEqual(hostRegistry.evaluateTrust({ ...presentationA, owner: "other" }), { trusted: false, reason: "owner-mismatch" });
  assert.deepEqual(hostRegistry.evaluateTrust({ ...presentationA, origin: ORIGIN_B }), { trusted: false, reason: "endpoint-mismatch" });
  assert.deepEqual(hostRegistry.evaluateTrust({ ...presentationA, credentialRef: REF_B }), { trusted: false, reason: "credential-mismatch" });
  assert.deepEqual(hostRegistry.evaluateTrust({ ...presentationA, hostId: hostB.hostId }), { trusted: false, reason: "unapproved" });
  assert.deepEqual(hostRegistry.evaluateTrust({ ...presentationA, hostId: `host-${"f".repeat(32)}` }), { trusted: false, reason: "unknown-host" });
  assert.deepEqual(hostRegistry.evaluateTrust({ ...presentationA, hostId: "tampered" }), { trusted: false, reason: "invalid-request" });

  const approvedB = await call("POST", `${P}/hosts/${hostB.hostId}/approve`, { cookie: COOKIE, body: { approvalId: approvalIdOf(createdB), confirm: true } });
  assert.equal(approvedB.status, 200);
  assert.deepEqual(hostRegistry.evaluateTrust({ hostId: hostB.hostId, owner: "owner", origin: ORIGIN_B, credentialRef: REF_B }), { trusted: true, reason: "trusted" });
  assert.deepEqual(hostRegistry.evaluateTrust({ hostId: hostA.hostId, owner: "owner", origin: ORIGIN_A, credentialRef: REF_A }), { trusted: true, reason: "trusted" });

  // A change is only a request until approved; the old approval no longer grants trust while it is pending.
  const changeRefConflict = await call("POST", `${P}/hosts/${hostA.hostId}/change`, {
    cookie: COOKIE,
    body: { credentialRef: REF_B, reason: "credential mix-up" },
  });
  assert.equal(changeRefConflict.status, 409);
  const changeA = await call("POST", `${P}/hosts/${hostA.hostId}/change`, {
    cookie: COOKIE,
    body: { displayName: "PC renamed", endpoints: [ORIGIN_A2], reason: "moved endpoint" },
  });
  assert.equal(changeA.status, 200);
  const changeApprovalA = approvalIdOf(changeA);
  assert.equal(hostOf(changeA).hostId, hostA.hostId);
  assert.equal(hostOf(changeA).trustState, "reauthorization-required");
  assert.equal(hostOf(changeA).pendingChange?.kind, "change");
  assert.equal(hostOf(changeA).endpoints[0]?.origin, ORIGIN_A);
  assert.deepEqual(hostRegistry.evaluateTrust(presentationA), { trusted: false, reason: "reauthorization-required" });

  clock.now += HOST_APPROVAL_TTL_MS + 1;
  const expired = await call("POST", `${P}/hosts/${hostA.hostId}/approve`, { cookie: COOKIE, body: { approvalId: changeApprovalA, confirm: true } });
  assert.equal(expired.status, 409);
  assert.equal(expired.json.error, "approval-expired");
  assert.deepEqual(hostRegistry.evaluateTrust(presentationA), { trusted: false, reason: "reauthorization-required" });

  const changeAgain = await call("POST", `${P}/hosts/${hostA.hostId}/change`, {
    cookie: COOKIE,
    body: { displayName: "PC renamed", endpoints: [ORIGIN_A2], reason: "moved endpoint" },
  });
  assert.equal(changeAgain.status, 200);
  const approvedChange = await call("POST", `${P}/hosts/${hostA.hostId}/approve`, { cookie: COOKIE, body: { approvalId: approvalIdOf(changeAgain), confirm: true } });
  assert.equal(approvedChange.status, 200);
  assert.equal(hostOf(approvedChange).hostId, hostA.hostId);
  assert.equal(hostOf(approvedChange).displayName, "PC renamed");
  assert.equal(hostOf(approvedChange).trustState, "approved");
  assert.equal(hostOf(approvedChange).endpoints[0]?.origin, ORIGIN_A2);
  assert.equal(hostOf(approvedChange).pendingChange, null);
  assert.deepEqual(hostRegistry.evaluateTrust(presentationA), { trusted: false, reason: "endpoint-mismatch" });
  const movedPresentation = { ...presentationA, origin: ORIGIN_A2 };
  assert.deepEqual(hostRegistry.evaluateTrust(movedPresentation), { trusted: true, reason: "trusted" });

  const revokeB = await call("POST", `${P}/hosts/${hostB.hostId}/revoke`, { cookie: COOKIE, body: { reason: "retire PC B" } });
  assert.equal(revokeB.status, 200);
  assert.equal(hostOf(revokeB).trustState, "reauthorization-required");
  assert.equal(hostOf(revokeB).pendingChange?.kind, "revoke");
  const revocationApprovalB = approvalIdOf(revokeB);
  assert.deepEqual(hostRegistry.evaluateTrust({ hostId: hostB.hostId, owner: "owner", origin: ORIGIN_B, credentialRef: REF_B }), { trusted: false, reason: "reauthorization-required" });
  const revokedB = await call("POST", `${P}/hosts/${hostB.hostId}/approve`, { cookie: COOKIE, body: { approvalId: revocationApprovalB, confirm: true } });
  assert.equal(revokedB.status, 200);
  assert.equal(hostOf(revokedB).trustState, "revoked");
  assert.equal(hostOf(revokedB).revocation?.revokedBy, "owner");
  assert.equal(hostOf(revokedB).revocation?.reason, "retire PC B");
  assert.deepEqual(hostRegistry.evaluateTrust({ hostId: hostB.hostId, owner: "owner", origin: ORIGIN_B, credentialRef: REF_B }), { trusted: false, reason: "revoked" });
  assert.equal((await call("POST", `${P}/hosts/${hostB.hostId}/change`, { cookie: COOKIE, body: { displayName: "again", reason: "after revoke" } })).status, 409);

  const listed = await call("GET", `${P}/hosts`, { cookie: COOKIE });
  assert.equal(listed.status, 200);
  const hosts = hostsOf(listed);
  assert.equal(hosts.length, 2);
  assert.equal(hosts.some((host) => host.hostId === hostA.hostId && host.trustState === "approved"), true);
  assert.equal(hosts.some((host) => host.hostId === hostB.hostId && host.trustState === "revoked"), true);
  assert.equal(listed.text.includes(API), false);
  assert.equal(listed.text.includes(TOKEN), false);
});

test("host API rejects cross-origin calls, other owners and failed re-authorization", async () => {
  const created = await call("POST", `${P}/hosts`, {
    cookie: COOKIE,
    body: { displayName: "PC C", endpoints: [ORIGIN_A], credentialRef: { scheme: "vault", reference: "vault:hosts/pc-c/credential" }, reason: "register C" },
  });
  assert.equal(created.status, 201);
  const hostC = hostOf(created);
  const approved = await call("POST", `${P}/hosts/${hostC.hostId}/approve`, { cookie: COOKIE, body: { approvalId: approvalIdOf(created), confirm: true } });
  assert.equal(approved.status, 200);
  const presentationC = { hostId: hostC.hostId, owner: "owner", origin: ORIGIN_A, credentialRef: { scheme: "vault", reference: "vault:hosts/pc-c/credential" } };

  // Cross-origin and non-JSON mutations are refused before any state changes.
  const badOrigin = await call("POST", `${P}/hosts/${hostC.hostId}/change`, {
    cookie: COOKIE,
    origin: "https://evil.example",
    body: { displayName: "Evil", reason: "cross-origin" },
  });
  assert.equal(badOrigin.status, 403);
  assert.equal(badOrigin.json.error, "cross-origin-refused");
  const badType = await call("POST", `${P}/hosts/${hostC.hostId}/change`, {
    cookie: COOKIE,
    type: "text/plain",
    body: { displayName: "Evil", reason: "cross-origin" },
  });
  assert.equal(badType.status, 403);
  assert.deepEqual(hostRegistry.evaluateTrust(presentationC), { trusted: true, reason: "trusted" });

  sessionCurrent = false;
  try {
    const notCurrent = await call("GET", `${P}/hosts`, { cookie: COOKIE });
    assert.equal(notCurrent.status, 403);
    assert.equal(notCurrent.json.error, "owner-session-denied");
  } finally {
    sessionCurrent = true;
  }
  sessionSuspicious = true;
  try {
    const suspicious = await call("GET", `${P}/hosts`, { cookie: COOKIE });
    assert.equal(suspicious.status, 403);
  } finally {
    sessionSuspicious = false;
  }

  sessionUser = "other";
  try {
    const otherList = await call("GET", `${P}/hosts`, { cookie: COOKIE });
    assert.equal(otherList.status, 200);
    assert.equal(hostsOf(otherList).some((host) => host.hostId === hostC.hostId), false);
    const otherApprove = await call("POST", `${P}/hosts/${hostC.hostId}/revoke`, { cookie: COOKIE, body: { reason: "cross-owner" } });
    assert.equal(otherApprove.status, 403);
    assert.equal(otherApprove.json.error, "host-owner-mismatch");
  } finally {
    sessionUser = "owner";
  }

  const change = await call("POST", `${P}/hosts/${hostC.hostId}/change`, {
    cookie: COOKIE,
    body: { endpoints: [ORIGIN_A2], reason: "move C" },
  });
  assert.equal(change.status, 200);
  assert.deepEqual(hostRegistry.evaluateTrust(presentationC), { trusted: false, reason: "reauthorization-required" });

  // The approval call re-checks the owner session; if it fails, nothing is applied.
  sessionCheckBudget = 1;
  try {
    const reauthFailed = await call("POST", `${P}/hosts/${hostC.hostId}/approve`, { cookie: COOKIE, body: { approvalId: approvalIdOf(change), confirm: true } });
    assert.equal(reauthFailed.status, 401);
    assert.equal(reauthFailed.json.error, "owner-sign-in-required");
  } finally {
    sessionCheckBudget = null;
  }
  assert.equal(hostRegistry.lookup(hostC.hostId)?.trustState, "reauthorization-required");
  assert.equal(hostRegistry.lookup(hostC.hostId)?.endpoints[0]?.origin, ORIGIN_A);

  const approvedChange = await call("POST", `${P}/hosts/${hostC.hostId}/approve`, { cookie: COOKIE, body: { approvalId: approvalIdOf(change), confirm: true } });
  assert.equal(approvedChange.status, 200);
  assert.equal(hostOf(approvedChange).trustState, "approved");
  assert.equal(hostOf(approvedChange).endpoints[0]?.origin, ORIGIN_A2);
  assert.deepEqual(hostRegistry.evaluateTrust({ ...presentationC, origin: ORIGIN_A2 }), { trusted: true, reason: "trusted" });
});
