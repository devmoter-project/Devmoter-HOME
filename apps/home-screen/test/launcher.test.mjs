import assert from "node:assert/strict";
import { once } from "node:events";
import test from "node:test";
import { configuredState, createLauncher, parseLauncherRegistry, readPorts } from "../server.mjs";

test("selects distinct standalone port defaults and validates overrides", () => {
  assert.deepEqual(readPorts({}), { launcherPort: 8791, homePort: 8790 });
  assert.deepEqual(readPorts({ DEVMOTER_HOME_SCREEN_PORT: "9877", DEVMOTER_HOME_PORT: "9878" }), {
    launcherPort: 9877, homePort: 9878,
  });
  assert.throws(() => readPorts({ DEVMOTER_HOME_PORT: "8791" }), /distinct/);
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
  const first = { id: "editor", name: "  Editor  ", icon: "box", implemented: true, url: "http://127.0.0.1:18800/" };
  const second = { id: "notes", name: "Notes", icon: "book", implemented: false, url: first.url };
  assert.deepEqual(parseLauncherRegistry({ products: [
    null, { id: "editor", name: "Missing icon", implemented: true }, first,
    { ...first, name: "Duplicate" }, second, { ...second, id: "   " },
  ] }), [
    { ...first, name: "Editor" },
    { ...second, url: null },
  ]);
  assert.deepEqual(parseLauncherRegistry(null), []);
  assert.deepEqual(parseLauncherRegistry({ products: {} }), []);
});

test("serves the app, state and PWA assets on an isolated loopback socket", async (t) => {
  const app = createLauncher(8790).listen(0, "127.0.0.1");
  t.after(() => new Promise((resolve) => app.close(resolve)));
  await once(app, "listening");
  const origin = `http://127.0.0.1:${app.address().port}`;
  const html = await fetch(origin + "/");
  assert.equal(html.status, 200);
  assert.match(html.headers.get("content-security-policy"), /frame-ancestors 'none'/);
  assert.match(await html.text(), /クイック検索/);
  const state = await fetch(origin + "/api/state");
  assert.equal(state.headers.get("cache-control"), "no-store");
  assert.deepEqual(await state.json(), configuredState(8790));
  for (const path of ["/app.js", "/search.mjs", "/manifest.webmanifest", "/icon.svg", "/sw.js", "/style.css"]) {
    const res = await fetch(origin + path);
    assert.equal(res.status, 200);
    await res.arrayBuffer();
  }
});
