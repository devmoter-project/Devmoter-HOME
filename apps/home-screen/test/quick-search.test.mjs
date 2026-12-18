import assert from "node:assert/strict";
import test from "node:test";
import {
  filterHomeProducts,
  parseRecentIds,
  recordRecentId,
  scoreEntry,
  scoreToken,
  searchCommands,
} from "../public/search.mjs";

const sampleState = {
  remote: false,
  homeUrl: "http://127.0.0.1:8790/",
  products: [
    { id: "fast", name: "FAST", icon: "bolt", implemented: true, status: "running", attention: 0, url: "http://127.0.0.1:8787/" },
    { id: "terminal", name: "Terminal", icon: "terminal", implemented: true, status: "stopped", attention: 0, url: "http://127.0.0.1:8795/" },
    { id: "connect", name: "Connect", icon: "chat", implemented: true, status: "running", attention: 2, url: "http://127.0.0.1:8641/" },
    { id: "security-agent", name: "Security Agent", icon: "shield", implemented: true, status: "running", attention: 0, url: "http://127.0.0.1:8801/console" },
    { id: "sentinel", name: "Sentinel", icon: "eye", implemented: false, status: "unknown", attention: 0, url: null },
  ],
  approvals: {
    connected: true,
    items: [
      { id: "a1", kind: "exec", product: "FAST", requester: "agent", requestedAt: "2026-12-16T00:00:00Z", summary: "deploy staging", requiresStepUp: false },
    ],
  },
  activity: {
    connected: true,
    items: [
      { at: "2026-12-16T00:01:00Z", kind: "approved", product: "Vault", actor: "owner", summary: "rotated api key" },
    ],
  },
};

test("scoreToken: exact > prefix > boundary > substring > subsequence > miss", () => {
  const exact = scoreToken("terminal", "terminal");
  const prefix = scoreToken("terminal", "term");
  const boundary = scoreToken("Security Agent", "agent");
  const sub = scoreToken("terminal", "min");
  const fuzzy = scoreToken("terminal", "trm");
  const miss = scoreToken("terminal", "xyz");
  assert.ok(exact > prefix && prefix > boundary && boundary > sub && sub > fuzzy && fuzzy > 0);
  assert.equal(miss, 0);
});

test("scoreEntry: multi-token query requires all tokens to match", () => {
  assert.ok(scoreEntry("sec agent", ["Security Agent"], ["security"]) > 0);
  assert.equal(scoreEntry("sec missing", ["Security Agent"], ["security"]), 0);
});

test("searchCommands: empty query surfaces recent openable products first", () => {
  const { groups } = searchCommands(sampleState, "", ["terminal", "sentinel", "connect"]);
  assert.equal(groups[0].id, "recent");
  assert.deepEqual(groups[0].items.map((i) => i.id), ["terminal", "connect"]);
  assert.equal(groups[1].id, "products");
  assert.equal(groups[2].id, "nav");
});

test("searchCommands: Japanese and English aliases find products and keep launch URLs", () => {
  const termRes = searchCommands(sampleState, "ターミナル");
  assert.equal(termRes.groups[0].id, "products");
  assert.equal(termRes.groups[0].items[0].id, "terminal");
  assert.equal(termRes.groups[0].items[0].href, "http://127.0.0.1:8795/");
  assert.equal(termRes.groups[0].items[0].disabled, false);

  const fuzzyRes = searchCommands(sampleState, "sa");
  assert.equal(fuzzyRes.groups[0].items[0].id, "security-agent");

  const chatRes = searchCommands(sampleState, "チャット");
  assert.ok(chatRes.groups[0].items.some((i) => i.id === "connect"));

  const approvalsExact = searchCommands(sampleState, "承認");
  assert.equal(approvalsExact.flatItems[0].key, "view:approvals");
});

test("searchCommands: searches approvals and activity items and disables unimplemented/remote-unconfigured products", () => {
  const approvalRes = searchCommands(sampleState, "staging");
  assert.ok(approvalRes.groups.some((g) => g.id === "approvals"));

  const activityRes = searchCommands(sampleState, "rotated");
  assert.ok(activityRes.groups.some((g) => g.id === "activity"));

  const sentinelRes = searchCommands(sampleState, "sentinel");
  assert.equal(sentinelRes.groups[0].items[0].disabled, true);
  assert.equal(sentinelRes.groups[0].items[0].href, null);

  const remoteState = {
    ...sampleState,
    remote: true,
    products: [{ id: "terminal", name: "Terminal", icon: "terminal", implemented: true, status: "running", attention: 0, url: null }],
  };
  const remoteRes = searchCommands(remoteState, "terminal");
  assert.equal(remoteRes.groups[0].items[0].disabled, true);
  assert.equal(remoteRes.groups[0].items[0].subtitle, "遠隔未接続");
});

test("recent storage helpers: parse, deduplicate, and cap cleanly", () => {
  assert.deepEqual(parseRecentIds("not-json"), []);
  assert.deepEqual(parseRecentIds(JSON.stringify(["a", "b", "a", 123, ""])), ["a", "b"]);
  assert.deepEqual(recordRecentId(["a", "b", "c"], "b", 3), ["b", "a", "c"]);
  assert.deepEqual(recordRecentId(["a", "b", "c"], "d", 3), ["d", "a", "b"]);
});

test("filterHomeProducts: filters running products without mutating input", () => {
  const running = filterHomeProducts(sampleState.products, "running");
  assert.deepEqual(running.map((p) => p.id), ["fast", "connect", "security-agent"]);
  assert.equal(filterHomeProducts(sampleState.products, "all").length, sampleState.products.length);
});

test("directLinkBlocked: search marks cross-site-protected products and excludes them from recent", () => {
  const stateWithBlocked = {
    ...sampleState,
    products: [
      ...sampleState.products,
      { id: "wrapper", name: "Wrapper", icon: "box", implemented: true, status: "running", attention: 0, url: "http://127.0.0.1:8794/", directLinkBlocked: true },
    ],
  };
  const emptyRes = searchCommands(stateWithBlocked, "", ["wrapper", "fast"]);
  assert.deepEqual(emptyRes.groups[0].items.map((i) => i.id), ["fast"]);

  const wrapperRes = searchCommands(stateWithBlocked, "wrapper");
  assert.equal(wrapperRes.groups[0].items[0].id, "wrapper");
  assert.equal(wrapperRes.groups[0].items[0].directLinkBlocked, true);
  assert.match(wrapperRes.groups[0].items[0].subtitle, /URLコピーで開く/);
});
