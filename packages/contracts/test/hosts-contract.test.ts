import { test } from "node:test";
import assert from "node:assert/strict";
import {
  evaluateHostTrust,
  isHostCredentialRef,
  normalizeHostEndpoint,
  validateHomeHostRecord,
  validateHomeHostRegistryFile,
  validateHostApprovalInput,
  validateHostChangeInput,
  validateHostRegistrationInput,
  validateHostRevokeRequestInput,
  type HomeHostRecord,
} from "../src/index.ts";

const OWNER = "owner";
const NOW = "2026-12-20T00:00:00.000Z";
const LATER = "2026-12-20T00:05:00.000Z";
const HOST_A = `host-${"a".repeat(32)}`;
const HOST_B = `host-${"b".repeat(32)}`;
const ENDPOINT_A = `endpoint-${"1".repeat(16)}`;
const ENDPOINT_B = `endpoint-${"2".repeat(16)}`;
const APPROVAL_A = `approval-${"3".repeat(32)}`;
const APPROVAL_B = `approval-${"4".repeat(32)}`;
const ORIGIN_A = "https://pc-a.example.ts.net";
const ORIGIN_B = "https://pc-b.example.ts.net";
const REF_A = "vault:hosts/pc-a/credential";
const REF_B = "vault:hosts/pc-b/credential";

const approvedRecord = (hostId: string, endpointId: string, origin: string, reference: string): HomeHostRecord => ({
  hostId,
  owner: OWNER,
  displayName: "Same name",
  endpoints: [{ id: endpointId, origin, approvedBy: OWNER, approvedAt: NOW }],
  credentialRef: { scheme: "vault", reference },
  trustState: "approved",
  pendingChange: null,
  approval: { approvedBy: OWNER, approvedAt: NOW, reason: "initial approval" },
  revocation: null,
  createdAt: NOW,
  updatedAt: NOW,
});

const recordA = approvedRecord(HOST_A, ENDPOINT_A, ORIGIN_A, REF_A);
const recordB = approvedRecord(HOST_B, ENDPOINT_B, ORIGIN_B, REF_B);
const presentationA = { hostId: HOST_A, owner: OWNER, origin: ORIGIN_A, credentialRef: recordA.credentialRef };

test("host endpoints normalize to exact origins without credentials or paths", () => {
  assert.equal(normalizeHostEndpoint(ORIGIN_A), ORIGIN_A);
  assert.equal(normalizeHostEndpoint(`${ORIGIN_A}/`), ORIGIN_A);
  assert.equal(normalizeHostEndpoint("http://127.0.0.1:8790"), "http://127.0.0.1:8790");
  assert.equal(normalizeHostEndpoint("http://localhost:8790/"), "http://localhost:8790");
  assert.equal(normalizeHostEndpoint("http://[::1]:8790"), "http://[::1]:8790");
  for (const value of [
    "http://pc.example.ts.net",
    "https://user:pass@pc.example.ts.net",
    "https://pc.example.ts.net/path",
    "https://pc.example.ts.net?x=1",
    "https://pc.example.ts.net#id",
    "https://127.0.0.1:0",
    "ftp://pc.example.ts.net",
    "not a url",
    "",
    null,
  ]) {
    assert.equal(normalizeHostEndpoint(value), null, String(value));
  }
});

test("host credential references carry a scheme and never a raw secret", () => {
  assert.equal(isHostCredentialRef(recordA.credentialRef), true);
  assert.equal(isHostCredentialRef({ scheme: "security-agent", reference: "security-agent:service:home/host-a" }), true);
  assert.equal(isHostCredentialRef({ scheme: "vault", reference: "security-agent:service:home" }), false);
  assert.equal(isHostCredentialRef({ scheme: "vault", reference: "vault:sk-live-abcdefghijklmnop" }), false);
  assert.equal(isHostCredentialRef({ scheme: "vault", reference: "vault:hosts/a", token: "extra" }), false);
  assert.equal(isHostCredentialRef({ scheme: "plain", reference: "plain:hosts/a" }), false);
});

test("host registration and change inputs are validated and normalized", () => {
  const registration = validateHostRegistrationInput({
    displayName: " PC ",
    endpoints: [` ${ORIGIN_A}/ `, "http://127.0.0.1:8790"],
    credentialRef: recordA.credentialRef,
    reason: " first host ",
  });
  assert.deepEqual(registration, {
    ok: true,
    value: { displayName: "PC", endpoints: [ORIGIN_A, "http://127.0.0.1:8790"], credentialRef: recordA.credentialRef, reason: "first host" },
  });
  const duplicate = validateHostRegistrationInput({ displayName: "PC", endpoints: [ORIGIN_A, `${ORIGIN_A}/`], credentialRef: recordA.credentialRef, reason: "x" });
  assert.equal(duplicate.ok, false);
  if (!duplicate.ok) assert.ok(duplicate.issues.some((i) => i.code === "duplicate_endpoint"));
  const insecure = validateHostRegistrationInput({ displayName: "PC", endpoints: ["http://pc.example.ts.net"], credentialRef: recordA.credentialRef, reason: "x" });
  assert.equal(insecure.ok, false);
  const extra = validateHostRegistrationInput({ displayName: "PC", endpoints: [ORIGIN_A], credentialRef: recordA.credentialRef, reason: "x", token: "leak" });
  assert.equal(extra.ok, false);
  if (!extra.ok) assert.ok(extra.issues.some((i) => i.code === "unknown_field"));
  const noFields = validateHostChangeInput({ reason: "nothing" });
  assert.equal(noFields.ok, false);
  if (!noFields.ok) assert.ok(noFields.issues.some((i) => i.code === "empty_change"));
  assert.deepEqual(validateHostChangeInput({ endpoints: [ORIGIN_B], reason: " move " }), {
    ok: true,
    value: { reason: "move", endpoints: [ORIGIN_B] },
  });
  assert.equal(validateHostApprovalInput({ approvalId: APPROVAL_A, confirm: false }).ok, false);
  assert.equal(validateHostApprovalInput({ approvalId: APPROVAL_A, confirm: true }).ok, true);
  assert.equal(validateHostApprovalInput({ approvalId: "approval-bad", confirm: true }).ok, false);
  assert.equal(validateHostRevokeRequestInput({ reason: "" }).ok, false);
  assert.deepEqual(validateHostRevokeRequestInput({ reason: " retire " }), { ok: true, value: { reason: "retire" } });
});

test("host registry and record validation reject duplicates and inconsistent states", () => {
  assert.deepEqual(validateHomeHostRecord(recordA), []);
  const pending: HomeHostRecord = {
    ...recordA,
    endpoints: [],
    trustState: "pending-approval",
    approval: null,
    pendingChange: {
      approvalId: APPROVAL_A,
      kind: "register",
      requestedBy: OWNER,
      requestedAt: NOW,
      expiresAt: LATER,
      reason: "register",
      displayName: "Same name",
      endpoints: [ORIGIN_A],
      credentialRef: recordA.credentialRef,
    },
  };
  assert.deepEqual(validateHomeHostRecord(pending), []);
  const reauth: HomeHostRecord = {
    ...recordA,
    trustState: "reauthorization-required",
    pendingChange: {
      approvalId: APPROVAL_B,
      kind: "change",
      requestedBy: OWNER,
      requestedAt: NOW,
      expiresAt: LATER,
      reason: "move",
      endpoints: [ORIGIN_B],
    },
  };
  assert.deepEqual(validateHomeHostRecord(reauth), []);
  const revoked: HomeHostRecord = {
    ...recordA,
    trustState: "revoked",
    revocation: { revokedBy: OWNER, revokedAt: NOW, reason: "retire" },
  };
  assert.deepEqual(validateHomeHostRecord(revoked), []);
  assert.deepEqual(validateHomeHostRegistryFile({ schemaVersion: 1, hosts: [recordA, recordB] }), []);
  // Same display name is allowed for different hostIds, but a credential reference cannot be shared.
  assert.ok(validateHomeHostRegistryFile({ schemaVersion: 1, hosts: [recordA, { ...recordB, credentialRef: recordA.credentialRef }] }).some((i) => i.code === "duplicate_credential_ref"));
  assert.ok(validateHomeHostRegistryFile({ schemaVersion: 1, hosts: [recordA, recordB, { ...recordB, credentialRef: { scheme: "vault", reference: "vault:hosts/pc-c/credential" } }] }).some((i) => i.code === "duplicate_host_id"));
});

test("host trust decisions fail closed for every missing or mismatched condition", () => {
  assert.deepEqual(evaluateHostTrust(recordA, presentationA), { trusted: true, reason: "trusted" });
  // Names are never identifiers: the same record shape with host B's hostId does not trust host A.
  assert.deepEqual(evaluateHostTrust(recordB, presentationA), { trusted: false, reason: "unknown-host" });
  assert.deepEqual(evaluateHostTrust(null, presentationA), { trusted: false, reason: "unknown-host" });
  assert.deepEqual(evaluateHostTrust(recordA, { ...presentationA, owner: "other" }), { trusted: false, reason: "owner-mismatch" });
  assert.deepEqual(evaluateHostTrust(recordA, { ...presentationA, origin: ORIGIN_B }), { trusted: false, reason: "endpoint-mismatch" });
  assert.deepEqual(evaluateHostTrust(recordA, { ...presentationA, credentialRef: recordB.credentialRef }), { trusted: false, reason: "credential-mismatch" });
  assert.deepEqual(evaluateHostTrust(recordA, { ...presentationA, origin: "http://pc-a.example.ts.net" }), { trusted: false, reason: "invalid-request" });
  assert.deepEqual(evaluateHostTrust(recordA, { ...presentationA, hostId: "tampered" }), { trusted: false, reason: "invalid-request" });
  const pending: HomeHostRecord = {
    ...recordA,
    endpoints: [],
    trustState: "pending-approval",
    approval: null,
    pendingChange: {
      approvalId: APPROVAL_A, kind: "register", requestedBy: OWNER, requestedAt: NOW, expiresAt: LATER,
      reason: "register", displayName: "Same name", endpoints: [ORIGIN_A], credentialRef: recordA.credentialRef,
    },
  };
  assert.deepEqual(evaluateHostTrust(pending, presentationA), { trusted: false, reason: "unapproved" });
  const reauth: HomeHostRecord = {
    ...recordA,
    trustState: "reauthorization-required",
    pendingChange: { approvalId: APPROVAL_B, kind: "change", requestedBy: OWNER, requestedAt: NOW, expiresAt: LATER, reason: "move", endpoints: [ORIGIN_B] },
  };
  assert.deepEqual(evaluateHostTrust(reauth, presentationA), { trusted: false, reason: "reauthorization-required" });
  const revoked: HomeHostRecord = {
    ...recordA,
    trustState: "revoked",
    revocation: { revokedBy: OWNER, revokedAt: NOW, reason: "retire" },
  };
  assert.deepEqual(evaluateHostTrust(revoked, presentationA), { trusted: false, reason: "revoked" });
});
