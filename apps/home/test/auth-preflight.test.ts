import assert from "node:assert/strict";
import { test } from "node:test";
import { resolve } from "node:path";
import { inspectHomeAuthPreflight, runHomeAuthPreflight } from "../server/auth-preflight.ts";

const profile: NodeJS.ProcessEnv = {
  HOME: resolve("fixture-home"),
  DEVMOTER_HOME_AUTH: "required",
  DEVMOTER_HOME_HOST: "127.0.0.1",
  DEVMOTER_HOME_SECURITY_URL: "http://127.0.0.1:18801",
};
const indexPath = resolve("fixture-index.html");
const goodFile = { isFile: () => true, mode: 0o600 };

test("strict local checks do not disclose settings or claim an operational login", async () => {
  const paths: string[] = [];
  const lines: string[] = [];
  const tokenPath = resolve("fixture-owner-token");
  assert.equal(await runHomeAuthPreflight(["--json"], { ...profile, DEVMOTER_HOME_SECURITY_TOKEN_FILE: tokenPath }, line => lines.push(line), {
    indexPath, platform: "linux", readMetadata: async file => { paths.push(file); return goodFile; },
  }), 0);
  assert.deepEqual(paths, [tokenPath, indexPath]);
  const raw = lines.join("");
  const result = JSON.parse(raw);
  assert.equal(result.localChecksPassed, true);
  assert.equal(result.serviceReadiness, "not-checked");
  for (const value of [...paths, profile.DEVMOTER_HOME_SECURITY_URL!]) assert.ok(!raw.includes(value));
});

test("uses the existing fallback path and distinguishes open mode bits from missing build", async () => {
  const paths: string[] = [];
  const report = await inspectHomeAuthPreflight(profile, {
    indexPath, platform: "linux", readMetadata: async file => {
      paths.push(file);
      if (file === indexPath) throw Object.assign(new Error("fixture missing artifact"), { code: "ENOENT" });
      return { ...goodFile, mode: 0o644 };
    },
  });
  assert.deepEqual(paths, [resolve(profile.HOME!, ".devmoter", "security", "api-token"), indexPath]);
  assert.deepEqual(report.checks.slice(-2), [
    { check: "security-token-file", status: "permissions-open" },
    { check: "home-build", status: "missing" },
  ]);
  assert.equal(report.localChecksPassed, false);
});

test("disabled auth and invalid startup configuration never examine metadata", async () => {
  let read = 0;
  const readMetadata = async () => { read++; return goodFile; };
  const disabled = await inspectHomeAuthPreflight({ ...profile, DEVMOTER_HOME_AUTH: "off" }, { readMetadata });
  assert.deepEqual(disabled.checks, [{ check: "home-config", status: "ok" }, { check: "home-auth", status: "disabled" }]);
  const invalid = await inspectHomeAuthPreflight({ ...profile, DEVMOTER_HOME_PORT: "invalid-fixture-port" }, { readMetadata });
  assert.deepEqual(invalid.checks, [{ check: "home-config", status: "invalid" }]);
  assert.equal(read, 0);
});

test("missing Security Agent URL leaves token metadata untouched", async () => {
  const paths: string[] = [];
  const report = await inspectHomeAuthPreflight({ ...profile, DEVMOTER_HOME_SECURITY_URL: undefined }, {
    indexPath, readMetadata: async file => { paths.push(file); return goodFile; },
  });
  assert.deepEqual(paths, [indexPath]);
  assert.ok(report.checks.some(({ check, status }) => check === "security-agent-url" && status === "missing"));
  assert.equal(report.localChecksPassed, false);
});

test("uninspected Windows ACL cannot count as a pass", async () => {
  const options = { indexPath, platform: "win32" as const, readMetadata: async () => goodFile };
  const report = await inspectHomeAuthPreflight(profile, options);
  assert.ok(report.checks.some(({ check, status }) => check === "security-token-file" && status === "acl-not-checked"));
  assert.equal(report.serviceReadiness, "not-checked");
  assert.equal(report.localChecksPassed, false);
  assert.equal(await runHomeAuthPreflight(["--json"], profile, () => {}, options), 1);
});

test("invalid CLI arguments are not echoed", async () => {
  const lines: string[] = [];
  assert.equal(await runHomeAuthPreflight(["fixture-argument"], profile, line => lines.push(line)), 2);
  assert.ok(!lines.join("").includes("fixture-argument"));
});
