// Pure quick-search & command-palette helpers for the HOME launcher.
// Zero external dependencies; imported by both public/app.js and Node tests.

export const PRODUCT_ALIASES = Object.freeze({
  fast: ["ai", "chat", "cli", "チャット", "モデル"],
  agent: ["ai", "エージェント", "自動", "タスク"],
  connect: ["chat", "slack", "meet", "チャット", "連絡", "会議", "チーム"],
  vault: ["secret", "key", "password", "秘密", "鍵", "認証情報"],
  wrapper: ["provider", "api", "llm", "プロバイダ", "接続"],
  terminal: ["shell", "tty", "bash", "sh", "ターミナル", "端末", "コマンド"],
  browser: ["web", "preview", "ブラウザ", "プレビュー"],
  knowledge: ["notes", "wiki", "docs", "ノート", "知識", "メモ"],
  git: ["repo", "pr", "branch", "リポジトリ", "ブランチ", "コード"],
  office: ["doc", "sheet", "slide", "文書", "表計算", "資料", "オフィス"],
  db: ["base", "postgres", "sqlite", "duckdb", "database", "データベース", "データ"],
  base: ["db", "postgres", "sqlite", "duckdb", "database", "データベース", "データ"],
  "security-agent": ["security", "auth", "policy", "approval", "セキュリティ", "権限", "承認", "認可"],
  sentinel: ["monitor", "audit", "監視", "監査"],
});

export const STATUS_LABELS = Object.freeze({
  running: "稼働中",
  "auth-required": "認証必要",
  degraded: "一部異常",
  stopped: "停止中",
  unknown: "状態不明",
});

export function statusLabel(product) {
  if (!product?.implemented) return "未実装";
  return STATUS_LABELS[product.status] || "状態不明";
}

export function statusDetail(product) {
  const label = statusLabel(product);
  if (!product?.implemented) return label;
  const reason = product.statusReason;
  const code = Number.isInteger(product.httpStatus) ? product.httpStatus : null;
  if (reason === "ok") return code != null ? `${label} (HTTP ${code})` : label;
  if (reason === "auth_required") return `${label} (応答あり・未検証${code != null ? ` HTTP ${code}` : ""})`;
  if (reason === "connection_refused") return `${label} (接続拒否)`;
  if (reason === "timeout") return `${label} (タイムアウト)`;
  if (reason === "unreachable") return `${label} (到達不可)`;
  if (reason === "not_probed") return `${label} (未確認)`;
  if (reason === "no_health_endpoint") return `${label} (確認先未設定)`;
  if (typeof reason === "string" && reason.startsWith("http_")) {
    return `${label} (HTTP ${code ?? reason.slice(5)})`;
  }
  return code != null ? `${label} (HTTP ${code})` : label;
}

function normalize(value) {
  return typeof value === "string" ? value.trim().toLowerCase() : "";
}

function isBoundary(text, index) {
  if (index === 0) return true;
  const prev = text[index - 1];
  return prev === " " || prev === "-" || prev === "_" || prev === "/" || prev === ".";
}

/**
 * cmdk-inspired single-token fuzzy score in [0, 1].
 * Exact > prefix > word boundary > substring > ordered subsequence.
 */
export function scoreToken(candidate, token) {
  const text = normalize(candidate);
  const q = normalize(token);
  if (!text || !q) return 0;
  if (text === q) return 1;
  if (text.startsWith(q)) return 0.92 - Math.min(0.08, (text.length - q.length) * 0.002);

  const subIdx = text.indexOf(q);
  if (subIdx !== -1) {
    if (isBoundary(text, subIdx)) {
      return 0.84 - Math.min(0.08, subIdx * 0.003);
    }
    return 0.68 - Math.min(0.1, subIdx * 0.003);
  }

  // Ordered subsequence match (e.g. "sa" -> "security agent", "trm" -> "terminal").
  let qi = 0;
  let consecutive = 0;
  let boundaries = 0;
  let firstHit = -1;
  let lastHit = -1;
  for (let i = 0; i < text.length && qi < q.length; i++) {
    if (text[i] === q[qi]) {
      if (firstHit === -1) firstHit = i;
      if (lastHit === i - 1) consecutive++;
      if (isBoundary(text, i)) boundaries++;
      lastHit = i;
      qi++;
    }
  }
  if (qi < q.length) return 0;

  const span = Math.max(1, lastHit - firstHit + 1);
  const tightness = q.length / span;
  const boundaryRatio = boundaries / q.length;
  const consecutiveRatio = q.length > 1 ? consecutive / (q.length - 1) : 0;
  return Math.min(
    0.58,
    0.22 + tightness * 0.16 + boundaryRatio * 0.12 + consecutiveRatio * 0.08
  );
}

/**
 * Score an item across primary fields (weight 1.0) and secondary keywords (weight 0.82).
 * All whitespace-separated query tokens must match at least one field.
 */
export function scoreEntry(query, primaryFields, secondaryFields = []) {
  const tokens = normalize(query).split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return 0;
  let total = 0;
  for (const token of tokens) {
    let best = 0;
    for (const field of primaryFields) {
      const s = scoreToken(field, token);
      if (s > best) best = s;
    }
    for (const field of secondaryFields) {
      const s = scoreToken(field, token) * 0.82;
      if (s > best) best = s;
    }
    if (best === 0) return 0;
    total += best;
  }
  return total / tokens.length;
}

export function parseRecentIds(raw, max = 6) {
  if (typeof raw !== "string" || !raw.trim()) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const seen = new Set();
    const out = [];
    for (const item of parsed) {
      if (typeof item !== "string" || !item.trim() || seen.has(item)) continue;
      seen.add(item);
      out.push(item);
      if (out.length >= max) break;
    }
    return out;
  } catch {
    return [];
  }
}

export function recordRecentId(list, id, max = 6) {
  if (typeof id !== "string" || !id.trim()) return Array.isArray(list) ? list.slice(0, max) : [];
  const next = [id];
  if (Array.isArray(list)) {
    for (const item of list) {
      if (typeof item === "string" && item.trim() && item !== id) {
        next.push(item);
        if (next.length >= max) break;
      }
    }
  }
  return next;
}

function productToCommand(product, remote) {
  const openable = Boolean(product.implemented && product.url);
  const directLinkBlocked = Boolean(openable && !remote && product.directLinkBlocked);
  const label = !product.implemented
    ? "未実装"
    : remote && !product.url
      ? "遠隔未接続"
      : statusDetail(product);
  const aliases = PRODUCT_ALIASES[product.id] || [];
  return {
    key: `product:${product.id}`,
    kind: "product",
    id: product.id,
    title: product.name,
    subtitle: directLinkBlocked ? `${label} · URLコピーで開く` : label,
    icon: product.icon || "box",
    status: product.implemented ? product.status || "unknown" : "unimplemented",
    attention: product.implemented && product.attention > 0 ? product.attention : 0,
    href: openable ? product.url : null,
    remote: Boolean(remote),
    directLinkBlocked,
    disabled: !openable,
    primary: [product.name, product.id],
    secondary: [...aliases, label, product.url || ""],
  };
}

function navCommands(state) {
  const pendingCount = state?.approvals?.connected ? state.approvals.items.length : 0;
  const items = [];
  if (state?.homeUrl) {
    items.push({
      key: "action:home-login",
      kind: "link",
      title: "HOME を開く・サインイン",
      subtitle: "認証付き HOME",
      icon: "home",
      href: state.homeUrl,
      remote: Boolean(state.remote),
      disabled: false,
      primary: ["HOME を開く・サインイン", "サインイン", "ログイン"],
      secondary: ["home", "login", "signin", "auth", state.homeUrl],
    });
  }
  items.push(
    {
      key: "view:home",
      kind: "view",
      view: "home",
      title: "ホーム",
      subtitle: "製品一覧",
      icon: "home",
      disabled: false,
      primary: ["ホーム", "home"],
      secondary: ["launcher", "ランチャー", "一覧"],
    },
    {
      key: "view:approvals",
      kind: "view",
      view: "approvals",
      title: "承認",
      subtitle: pendingCount > 0 ? `${pendingCount}件待ち` : "Security Agent 参照",
      icon: "check",
      attention: pendingCount,
      disabled: false,
      primary: ["承認", "approvals"],
      secondary: ["approval", "security", "承認待ち"],
    },
    {
      key: "view:activity",
      kind: "view",
      view: "activity",
      title: "活動",
      subtitle: "監査・履歴",
      icon: "activity",
      disabled: false,
      primary: ["活動", "activity"],
      secondary: ["audit", "log", "履歴", "ログ"],
    },
    {
      key: "view:settings",
      kind: "view",
      view: "settings",
      title: "設定",
      subtitle: "接続・登録簿",
      icon: "gear",
      disabled: false,
      primary: ["設定", "settings"],
      secondary: ["config", "status", "接続", "登録簿"],
    }
  );
  return items;
}

/**
 * Build grouped quick-search results for the command palette.
 * Empty query surfaces recent products -> all products -> navigation.
 * Non-empty query ranks products, navigation, approvals, and activity by score.
 */
export function searchCommands(state, query = "", recentIds = []) {
  const products = Array.isArray(state?.products) ? state.products : [];
  const remote = Boolean(state?.remote);
  const recentIndex = new Map(recentIds.map((id, idx) => [id, idx]));
  const productItems = products.map((p) => productToCommand(p, remote));
  const navItems = navCommands(state);
  const q = normalize(query);

  if (!q) {
    const groups = [];
    const recentItems = recentIds
      .map((id) => productItems.find((item) => item.id === id && !item.disabled && !item.directLinkBlocked))
      .filter(Boolean)
      .slice(0, 4)
      .map((item) => ({ ...item, key: `recent:${item.id}` }));
    if (recentItems.length > 0) {
      groups.push({ id: "recent", label: "最近開いた", items: recentItems });
    }
    if (productItems.length > 0) {
      groups.push({ id: "products", label: "製品", items: productItems });
    }
    groups.push({ id: "nav", label: "移動", items: navItems });
    return { groups, flatItems: groups.flatMap((g) => g.items) };
  }

  const rank = (items, boostFn = () => 0) => {
    const scored = items
      .map((item, idx) => {
        const base = scoreEntry(q, item.primary, item.secondary);
        if (base <= 0) return null;
        return { item, score: base + boostFn(item), idx };
      })
      .filter(Boolean)
      .sort((a, b) => b.score - a.score || a.idx - b.idx);
    return { items: scored.map((entry) => entry.item), topScore: scored[0]?.score || 0 };
  };

  const matchedProducts = rank(productItems, (item) => {
    let bonus = 0;
    if (!item.disabled) bonus += 0.04;
    if (item.status === "running") bonus += 0.03;
    if (recentIndex.has(item.id)) bonus += 0.03 - recentIndex.get(item.id) * 0.004;
    return bonus;
  });

  const matchedNav = rank(navItems);

  const approvalItems = (state?.approvals?.items || []).map((item, i) => ({
    key: `approval:${item.id || i}`,
    kind: "view",
    view: "approvals",
    title: item.summary || item.kind || "承認",
    subtitle: [item.product, item.requester, item.requestedAt].filter(Boolean).join(" · "),
    icon: "check",
    disabled: false,
    primary: [item.summary || "", item.product || "", item.kind || ""],
    secondary: [item.requester || "", item.requestedAt || ""],
  }));
  const matchedApprovals = rank(approvalItems);

  const combinedActivity = [
    ...(state?.activity?.items || []),
    ...(state?.crossProductEvents?.items || []),
  ];
  const activityItems = combinedActivity.map((item, i) => ({
    key: `activity:${i}:${item.at || ""}`,
    kind: "view",
    view: "activity",
    title: item.summary || item.kind || "活動",
    subtitle: [item.product, item.actor, item.at].filter(Boolean).join(" · "),
    icon: "activity",
    disabled: false,
    primary: [item.summary || "", item.product || "", item.kind || ""],
    secondary: [item.actor || "", item.subject || "", item.at || ""],
  }));
  const matchedActivity = rank(activityItems);

  const groups = [];
  if (matchedProducts.items.length > 0) groups.push({ id: "products", label: "製品", items: matchedProducts.items, topScore: matchedProducts.topScore, priority: 0 });
  if (matchedNav.items.length > 0) groups.push({ id: "nav", label: "移動", items: matchedNav.items, topScore: matchedNav.topScore, priority: 1 });
  if (matchedApprovals.items.length > 0) groups.push({ id: "approvals", label: "承認", items: matchedApprovals.items, topScore: matchedApprovals.topScore, priority: 2 });
  if (matchedActivity.items.length > 0) groups.push({ id: "activity", label: "活動", items: matchedActivity.items, topScore: matchedActivity.topScore, priority: 3 });

  groups.sort((a, b) => {
    const scoreDiff = b.topScore - a.topScore;
    if (scoreDiff !== 0) return scoreDiff;
    return a.priority - b.priority;
  });

  const cleanGroups = groups.map(({ id, label, items }) => ({ id, label, items }));
  return { groups: cleanGroups, flatItems: cleanGroups.flatMap((g) => g.items) };
}

/**
 * Filter home-screen tiles by status mode ("all" | "running").
 */
export function filterHomeProducts(products, mode = "all") {
  if (!Array.isArray(products)) return [];
  if (mode === "running") {
    return products.filter((p) => p.implemented && p.status === "running");
  }
  return products;
}
