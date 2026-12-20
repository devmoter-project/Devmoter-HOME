import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

test("Authentication Center exposes owner-bound host registration UI (#531)", () => {
  const authCenter = readFileSync(new URL("../src/features/auth/AuthCenter.tsx", import.meta.url), "utf8");
  const registry = readFileSync(new URL("../src/features/auth/HostRegistry.tsx", import.meta.url), "utf8");
  const api = readFileSync(new URL("../src/services/auth-api.ts", import.meta.url), "utf8");
  assert.equal(authCenter.includes("HostRegistry"), true);
  for (const key of ["auth.hosts", "auth.hostApprove", "auth.hostChange", "auth.hostRevoke", "auth.hostTrust.", "auth.hostCredentialRef"]) {
    assert.equal(registry.includes(key), true, key);
  }
  const messages = readFileSync(new URL("../src/i18n/messages.ts", import.meta.url), "utf8");
  for (const key of ["auth.hostTrust.pending-approval", "auth.hostTrust.approved", "auth.hostTrust.reauthorization-required", "auth.hostTrust.revoked"]) {
    assert.equal(messages.includes(`"${key}"`), true, key);
  }
  for (const fn of ["listHosts", "registerHost", "approveHost", "requestHostChange", "requestHostRevoke"]) {
    assert.equal(api.includes(`export const ${fn}`), true, fn);
  }
  assert.equal(api.includes("confirm: true"), true);
  assert.equal(registry.includes("/approve"), false, "the UI uses the API helpers for approval");
});
