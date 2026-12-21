import assert from "node:assert/strict";
import { once } from "node:events";
import test from "node:test";
import { configuredState, createLauncher, parseLauncherRegistry, probeProduct, readPorts } from "../server.mjs";

test("selects distinct standalone port defaults and validates overrides", () => {
  assert.deepEqual(readPorts({}), { launcherPort: 8795, homePort: 8788 });
  assert.deepEqual(readPorts({ DEVMOTER_HOME_SCREEN_PORT: "9877", DEVMOTER_HOME_PORT: "9878" }), {
    launcherPort: 9877, homePort: 9878,
  });
  assert.throws(() => readPorts({ DEVMOTER_HOME_PORT: "8795" }), /distinct/);
  assert.throws(() => readPorts({ DEVMOTER_HOME_SCREEN_PORT: "65536" }), /TCP port/);
});

test("includes only local shortcuts and no measurements or operator feeds", () => {
  const state = configuredState(8790);
  assert.equal(state.homeUrl, "http://127.0.0.1:8790/");
  assert.equal(state.remote, false);
  assert.equal(state.products.length, 13);
  assert.equal(new Set(state.products.map((entry) => entry.id)).size, 13);
  assert.ok(state.products.some((entry) => entry.id === "browser" && new URL(entry.url).port === "8796"));
  assert.ok(state.products.every((entry) => entry.status === "unknown" && (!entry.url || new URL(entry.url).hostname === "127.0.0.1")));
  for (const feed of ["approvals", "activity", "crossProductEvents"]) {
    assert.deepEqual(state[feed], { connected: false, items: [] });
  }
});

test("ignores malformed shortcut metadata without hiding valid tiles", () => {
  const first = { id: "editor", name: "  Editor  ", icon: "box", implemented: true, url: "http://127.0.0.1:18800/", healthPath: "/healthz" };
  const second = { id: "notes", name: "Notes", icon: "book", implemented: false, url: first.url, healthPath: "/healthz" };
  const badHealth = { id: "bad", name: "Bad", icon: "box", implemented: true, url: first.url, healthPath: "http://example.com/health" };
  assert.deepEqual(parseLauncherRegistry({ products: [
    null, { id: "editor", name: "Missing icon", implemented: true }, first,
    { ...first, name: "Duplicate" }, second, { ...second, id: "   " }, badHealth,
  ] }), [
    { ...first, name: "Editor" },
    { ...second, url: null, healthPath: null },
    { ...badHealth, healthPath: null },
  ]);
  assert.deepEqual(parseLauncherRegistry(null), []);
  assert.deepEqual(parseLauncherRegistry({ products: {} }), []);
});

test("classifies loopback health probe results without credentials", async () => {
  const calls = [];
  const makeFetch = (impl) => async (url, init) => {
    calls.push({ url, init });
    return impl(url, init);
  };
  const product = { id: "fast", implemented: true, url: "http://127.0.0.1:8787/app", healthPath: "/api/health" };

  const ok = await probeProduct(product, { fetchImpl: makeFetch(() => new Response("ok", { status: 200 })) });
  assert.equal(ok.status, "running");
  assert.equal(ok.statusReason, "ok");
  assert.equal(ok.httpStatus, 200);
  assert.ok(ok.checkedAt);
  assert.equal(calls[0].url, "http://127.0.0.1:8787/api/health");
  assert.equal(calls[0].init.redirect, "error");
  assert.equal(calls[0].init.headers?.authorization, undefined);
  assert.equal(calls[0].init.headers?.cookie, undefined);

  const auth = await probeProduct(product, { fetchImpl: makeFetch(() => new Response("", { status: 401 })) });
  assert.equal(auth.status, "auth-required");
  assert.equal(auth.statusReason, "auth_required");
  assert.equal(auth.httpStatus, 401);

  const degraded = await probeProduct(product, { fetchImpl: makeFetch(() => new Response("", { status: 503 })) });
  assert.equal(degraded.status, "degraded");
  assert.equal(degraded.statusReason, "http_503");
  assert.equal(degraded.httpStatus, 503);

  const refused = await probeProduct(product, {
    fetchImpl: makeFetch(() => Promise.reject(Object.assign(new TypeError("fetch failed"), { cause: { code: "ECONNREFUSED" } }))),
  });
  assert.equal(refused.status, "stopped");
  assert.equal(refused.statusReason, "connection_refused");
  assert.equal(refused.httpStatus, null);

  const timeout = await probeProduct(product, {
    timeoutMs: 20,
    fetchImpl: makeFetch((_url, init) => new Promise((_resolve, reject) => {
      init.signal.addEventListener("abort", () => reject(Object.assign(new Error("aborted"), { name: "AbortError" })));
    })),
  });
  assert.equal(timeout.status, "unknown");
  assert.equal(timeout.statusReason, "timeout");
  assert.equal(timeout.httpStatus, null);

  const countBeforeSentinel = calls.length;
  const sentinel = await probeProduct({ id: "sentinel", implemented: false, url: null, healthPath: null }, {
    fetchImpl: makeFetch(() => new Response("ok", { status: 200 })),
  });
  assert.equal(sentinel.status, "unknown");
  assert.equal(sentinel.statusReason, "not_implemented");
  assert.equal(sentinel.checkedAt, null);
  assert.equal(calls.length, countBeforeSentinel);
});

test("serves the app, state and PWA assets on an isolated loopback socket", async (t) => {
  const probedUrls = [];
  const app = createLauncher(8790, {
    fetchImpl: async (url, init) => {
      probedUrls.push({ url, init });
      if (url === "http://127.0.0.1:8787/api/health") return new Response("ok", { status: 200 });
      return new Response("", { status: 401 });
    },
  }).listen(0, "127.0.0.1");
  t.after(() => new Promise((resolve) => app.close(resolve)));
  await once(app, "listening");
  const origin = `http://127.0.0.1:${app.address().port}`;
  const html = await fetch(origin + "/");
  assert.equal(html.status, 200);
  assert.match(html.headers.get("content-security-policy"), /frame-ancestors 'none'/);
  assert.match(await html.text(), /クイック検索/);
  const stateRes = await fetch(origin + "/api/state");
  assert.equal(stateRes.headers.get("cache-control"), "no-store");
  const state = await stateRes.json();
  assert.equal(state.homeUrl, "http://127.0.0.1:8790/");
  const fast = state.products.find((p) => p.id === "fast");
  assert.equal(fast.status, "running");
  assert.equal(fast.statusReason, "ok");
  assert.equal(fast.httpStatus, 200);
  const sentinel = state.products.find((p) => p.id === "sentinel");
  assert.equal(sentinel.status, "unknown");
  assert.equal(sentinel.statusReason, "not_implemented");
  assert.ok(probedUrls.every(({ url, init }) =>
    new URL(url).hostname === "127.0.0.1" &&
    init.headers?.authorization === undefined &&
    init.headers?.cookie === undefined
  ));
  for (const path of ["/app.js", "/search.mjs", "/manifest.webmanifest", "/icon.svg", "/sw.js", "/style.css"]) {
    const res = await fetch(origin + path);
    assert.equal(res.status, 200);
    await res.arrayBuffer();
  }
});
