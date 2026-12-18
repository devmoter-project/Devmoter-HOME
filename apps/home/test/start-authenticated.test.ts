import assert from "node:assert/strict";
import { test } from "node:test";
import { startAuthenticatedHome } from "../server/start-authenticated.ts";

function fixture(check: () => Promise<number>) {
  const events: string[] = [];
  const lines: string[] = [];
  return {
    events, lines, io: {
      preflight: async () => { events.push("preflight"); return check(); },
      startHome: async () => { events.push("home"); },
      write: (text: string) => { lines.push(text); },
    },
  };
}

test("starts only foreground HOME, once, following successful local checks", async () => {
  const f = fixture(async () => 0);
  assert.equal(await startAuthenticatedHome([], f.io), 0);
  assert.deepEqual(f.events, ["preflight", "home"]);
  assert.deepEqual(f.lines, []);
});

test("all unsuccessful checks stop before any service startup", async () => {
  for (const status of [1, 2, -1]) {
    const f = fixture(async () => status);
    assert.equal(await startAuthenticatedHome([], f.io), 1);
    assert.deepEqual(f.events, ["preflight"]);
  }
});

test("an unavailable preflight never defaults to starting HOME", async () => {
  const f = fixture(async () => { throw new Error("unavailable"); });
  await assert.rejects(() => startAuthenticatedHome([], f.io), /unavailable/);
  assert.deepEqual(f.events, ["preflight"]);
});

test("a failed startup is not retried or downgraded", async () => {
  const f = fixture(async () => 0);
  f.io.startHome = async () => { f.events.push("failed"); throw new Error("cannot start"); };
  await assert.rejects(() => startAuthenticatedHome([], f.io), /cannot start/);
  assert.deepEqual(f.events, ["preflight", "failed"]);
});

test("help and unsupported flags are side-effect free and do not echo arguments", async () => {
  for (const args of [["--help"], ["--unknown"], ["--help", "fixture-value"]]) {
    const f = fixture(async () => 0);
    assert.equal(await startAuthenticatedHome(args, f.io), args.length === 1 && args[0] === "--help" ? 0 : 2);
    assert.deepEqual(f.events, []);
    assert.equal(f.lines.length, 1);
    assert.ok(!f.lines[0].includes("fixture-value"));
  }
});
