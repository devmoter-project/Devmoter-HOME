// Devmoter-HOME DevMoter-Auth adapter tests (Track B, 2026-12-21).
// These verify the fail-closed contract only; live Auth E2E is NOT verified
// (Auth signing/JWKS/transport unimplemented at a182ade).
import test from "node:test";
import assert from "node:assert/strict";
import {
  DEVMOTER_AUTH_AUDIENCE, buildAuthorizationRequest, createDevMoterAuthAdapter,
  validateEvidenceShape, validateIssuerUrl, verifyEvidence,
} from "../server/devmoter-auth-adapter.ts";

const NOW = 1_800_000_000;
const good = () => ({
  schema_version: "1.0", issuer: "http://127.0.0.1:8787",
  audience: DEVMOTER_AUTH_AUDIENCE, subject: "owner-1",
  issued_at: NOW - 10, expires_at: NOW + 600, session_id: "ses_test",
  amr: ["pwd", "totp"], grants_permissions: false, metadata: {},
});
const code = (fn: () => unknown): string | null => { try { fn(); } catch (e) { return (e as { code: string }).code; } return null; };
const acode = async (p: Promise<unknown>): Promise<string | null> => { try { await p; } catch (e) { return (e as { code: string }).code; } return null; };

test("valid shape yields principal granting no permissions", () => {
  const p = validateEvidenceShape(good(), { nowSeconds: NOW, requiredAmr: ["totp"] });
  assert.equal(p.subject, "owner-1");
  assert.equal(p.grantsPermissions, false);
});
test("expired / wrong audience / wrong issuer / grants_permissions deny", () => {
  assert.equal(code(() => validateEvidenceShape({ ...good(), expires_at: NOW - 1, issued_at: NOW - 700 }, { nowSeconds: NOW })), "auth_evidence_expired");
  assert.equal(code(() => validateEvidenceShape({ ...good(), audience: "devmoter:other" }, { nowSeconds: NOW })), "auth_evidence_audience_mismatch");
  assert.equal(code(() => validateEvidenceShape({ ...good(), issuer: "http://127.0.0.1:9999" }, { nowSeconds: NOW })), "auth_evidence_issuer_mismatch");
  assert.equal(code(() => validateEvidenceShape({ ...good(), grants_permissions: true }, { nowSeconds: NOW })), "auth_evidence_must_not_grant_permissions");
  assert.equal(code(() => validateEvidenceShape(good(), { nowSeconds: NOW, requiredAmr: ["webauthn"] })), "auth_evidence_amr_insufficient");
});
test("unsigned evidence never authenticates (fail-closed, no fallback)", async () => {
  assert.equal(await acode(verifyEvidence(good(), { nowSeconds: NOW })), "auth_verification_unavailable");
  assert.equal(await acode(verifyEvidence(good(), { nowSeconds: NOW, verifySignature: async () => false })), "auth_verification_failed");
  const p = await verifyEvidence(good(), { nowSeconds: NOW, introspect: async () => true });
  assert.equal(p.subject, "owner-1");
});
test("disabled adapter denies instead of falling back", async () => {
  const a = createDevMoterAuthAdapter({ introspect: async () => true });
  assert.equal(await acode(a.authenticate(good(), { nowSeconds: NOW })), "auth_adapter_disabled");
  const b = createDevMoterAuthAdapter({ enabled: true, introspect: async () => true });
  assert.equal((await b.authenticate(good(), { nowSeconds: NOW })).subject, "owner-1");
});
test("issuer policy: loopback only by default, no public http", () => {
  assert.equal(validateIssuerUrl("http://127.0.0.1:8787"), "http://127.0.0.1:8787");
  assert.equal(code(() => validateIssuerUrl("http://example.com:8787")), "auth_issuer_not_allowed");
  assert.equal(code(() => validateIssuerUrl("https://host.example.ts.net")), "auth_issuer_not_allowed");
  assert.equal(validateIssuerUrl("https://host.example.ts.net", { allowTailscaleServeIssuer: true }), "https://host.example.ts.net");
});
test("discovery without signing/JWKS fails closed", async () => {
  const a = createDevMoterAuthAdapter({
    enabled: true,
    fetchImpl: (async () => ({ ok: true, json: async () => ({ issuer: "http://127.0.0.1:8787", signing_implemented: false, jwks_implemented: false }) })) as unknown as typeof fetch,
  });
  assert.equal(await acode(a.fetchDiscovery()), "auth_verification_unavailable");
});
test("authorization request is code + PKCE S256 only", () => {
  const url = buildAuthorizationRequest({ clientId: "devmoter:home", redirectUri: "http://127.0.0.1:3000/callback", state: "s", nonce: "n", codeChallenge: "c".repeat(43) });
  assert.match(url, /response_type=code/);
  assert.match(url, /code_challenge_method=S256/);
  assert.equal(code(() => buildAuthorizationRequest({ clientId: "x", redirectUri: "http://evil.example/cb", state: "s", nonce: "n", codeChallenge: "c" })), "auth_oauth_redirect_invalid");
});
