import {
  filterHomeProducts,
  parseRecentIds,
  recordRecentId,
  searchCommands,
  statusDetail,
  statusLabel,
} from "./search.mjs";

// Stroke SVG icons (FAST design language: line icons, no emoji).
const ICONS = {
  home: '<path d="M3 10.5 12 3l9 7.5"/><path d="M5.5 9.5V20a1 1 0 0 0 1 1h11a1 1 0 0 0 1-1V9.5"/><path d="M9.5 21v-6h5v6"/>',
  bolt: '<path d="M13 2 4 14h6l-1 8 9-12h-6l1-8z"/>',
  agent: '<circle cx="12" cy="8" r="3.5"/><path d="M5 20c1.5-3.5 4-5 7-5s5.5 1.5 7 5"/>',
  chat: '<path d="M21 12a8 8 0 0 1-8 8H4l2-3a8 8 0 1 1 15-5z"/><path d="M8.5 11h.01M12 11h.01M15.5 11h.01"/>',
  lock: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/><path d="M12 15v2"/>',
  box: '<path d="M3 8l9-5 9 5v8l-9 5-9-5V8z"/><path d="M3 8l9 5 9-5M12 13v8"/>',
  terminal: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 9l3 3-3 3M12.5 15H17"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.5 2.6 3.8 5.7 3.8 9S14.5 18.4 12 21c-2.5-2.6-3.8-5.7-3.8-9S9.5 5.6 12 3z"/>',
  book: '<path d="M5 3h13a1 1 0 0 1 1 1v17H6a2 2 0 0 1-2-2V4a1 1 0 0 1 1-1z"/><path d="M4 19a2 2 0 0 1 2-2h13"/>',
  branch: '<circle cx="6" cy="6" r="2.5"/><circle cx="6" cy="18" r="2.5"/><circle cx="18" cy="8" r="2.5"/><path d="M6 8.5v7M18 10.5c0 4-5 3.5-8.5 5"/>',
  doc: '<path d="M7 3h7l4 4v14H7z"/><path d="M14 3v4h4M10 12h5M10 16h5"/>',
  db: '<ellipse cx="12" cy="5.5" rx="8" ry="2.8"/><path d="M4 5.5v13c0 1.6 3.6 2.8 8 2.8s8-1.2 8-2.8v-13"/><path d="M4 12c0 1.6 3.6 2.8 8 2.8s8-1.2 8-2.8"/>',
  shield: '<path d="M12 3l7 3v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6l7-3z"/><path d="M9 12l2 2 4-4"/>',
  eye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/>',
  check: '<circle cx="12" cy="12" r="9"/><path d="M8.5 12.5l2.5 2.5 4.5-5"/>',
  activity: '<path d="M3 12h4l2.5-6 4 12L16 12h5"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M16.5 16.5 21 21"/>',
  gear: '<circle cx="12" cy="12" r="3.2"/><path d="M12 2.8v3M12 18.2v3M2.8 12h3M18.2 12h3M5.5 5.5l2.1 2.1M16.4 16.4l2.1 2.1M18.5 5.5l-2.1 2.1M7.6 16.4l-2.1 2.1"/>',
};

const RECENT_KEY = "devmoter.home.recent.v1";
const THEME_KEY = "devmoter.home.theme.v1";

function readTheme() {
  try {
    const v = localStorage.getItem(THEME_KEY);
    return v === "light" || v === "dark" ? v : "system";
  } catch {
    return "system";
  }
}

function applyTheme(pref) {
  const mode = pref === "light" || pref === "dark" ? pref : "system";
  if (mode === "system") {
    delete document.documentElement.dataset.theme;
  } else {
    document.documentElement.dataset.theme = mode;
  }
  try {
    localStorage.setItem(THEME_KEY, mode);
  } catch {
    // Ignore storage failures.
  }
}

applyTheme(readTheme());

function iconSvg(name) {
  const body = ICONS[name] || ICONS.box;
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
}

let state = null;
let currentView = "home";
let homeFilter = "all";
let paletteOpen = false;
let guideOpen = false;
let guideUrlValue = "";
let paletteResults = { groups: [], flatItems: [] };
let activeIndex = 0;
let lastFocused = null;

function readRecent() {
  try {
    return parseRecentIds(localStorage.getItem(RECENT_KEY));
  } catch {
    return [];
  }
}

function saveRecent(id) {
  try {
    const next = recordRecentId(readRecent(), id);
    localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota / private mode failures.
  }
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

function showView(view) {
  if (!["home", "approvals", "activity", "settings"].includes(view)) return;
  currentView = view;
  for (const name of ["home", "approvals", "activity", "settings"]) {
    document.getElementById(`view-${name}`).hidden = name !== view;
  }
  document.querySelectorAll(".dock-item[data-view]").forEach((item) => {
    const active = item.dataset.view === view;
    item.classList.toggle("active", active);
    if (active) item.setAttribute("aria-current", "page");
    else item.removeAttribute("aria-current");
  });
  window.scrollTo({ top: 0 });
}

function renderHome() {
  const approvals = state.approvals;
  const count = approvals.connected ? approvals.items.length : 0;
  const widget = document.getElementById("widget");
  widget.hidden = count === 0;
  document.getElementById("widget-count").textContent = String(count);

  const dockBadge = document.getElementById("dock-badge");
  dockBadge.hidden = count === 0;
  dockBadge.textContent = String(count);

  const runningCount = state.products.filter((p) => p.implemented && p.status === "running").length;
  document.getElementById("running-count").textContent = String(runningCount);

  const visibleProducts = filterHomeProducts(state.products, homeFilter);
  const grid = document.getElementById("grid");
  grid.replaceChildren();

  for (const product of visibleProducts) {
    const openable = Boolean(product.implemented && product.url);
    const directBlocked = Boolean(openable && !state.remote && product.directLinkBlocked);
    const tile = el(openable ? (directBlocked ? "button" : "a") : "div", "tile");
    tile.setAttribute("role", "listitem");
    if (!product.implemented) {
      tile.classList.add("unimplemented");
      tile.setAttribute("aria-disabled", "true");
    } else if (directBlocked) {
      tile.type = "button";
      tile.addEventListener("click", () => openLaunchGuide(product.name, product.url));
    } else if (openable) {
      tile.href = product.url;
      if (state.remote) tile.rel = "noreferrer";
      tile.addEventListener("click", () => saveRecent(product.id));
    }
    const iconBox = el("span", "tile-icon");
    iconBox.innerHTML = iconSvg(product.icon);
    if (product.implemented && product.attention > 0) {
      iconBox.append(el("span", "badge", String(product.attention)));
    }
    if (product.implemented) {
      const dot = el("span", `status-dot ${product.status}`);
      dot.title = statusDetail(product);
      iconBox.append(dot);
    }
    tile.append(iconBox, el("span", "tile-name", product.name));
    if (!product.implemented) {
      tile.append(el("span", "unimplemented-label", "未実装"));
    } else if (state.remote && !product.url) {
      tile.setAttribute("aria-disabled", "true");
      tile.append(el("span", "unimplemented-label", "遠隔未接続"));
    }
    grid.append(tile);
  }

  const gridEmpty = document.getElementById("grid-empty");
  if (visibleProducts.length === 0) {
    gridEmpty.hidden = false;
    gridEmpty.textContent =
      homeFilter === "running" ? "稼働中の製品はありません" : "登録された製品はありません";
  } else {
    gridEmpty.hidden = true;
  }

  const note = document.getElementById("home-note");
  note.hidden = false;
  note.replaceChildren();
  if (state.homeUrl) {
    const link = el("a", "home-login", "HOME を開く・サインイン");
    link.href = state.homeUrl;
    if (state.remote) link.rel = "noreferrer";
    note.append(link);
  } else {
    note.textContent = state.remote ? "認証付き HOME の遠隔接続先が未設定" : "HOME 未接続";
  }
}

function card(tags, summary, meta) {
  const node = el("div", "card");
  const head = el("div");
  for (const tag of tags.filter(Boolean)) head.append(el("span", "tag", tag));
  node.append(head);
  if (summary) node.append(el("div", "summary", summary));
  if (meta) node.append(el("div", "meta", meta));
  return node;
}

function renderApprovals() {
  const body = document.getElementById("approvals-body");
  body.replaceChildren();
  if (!state.approvals.connected) {
    body.append(el("div", "empty", "Security Agent で確認してください"));
    return;
  }
  if (state.approvals.items.length === 0) {
    body.append(el("div", "empty", "承認待ちはありません"));
    return;
  }
  for (const item of state.approvals.items) {
    body.append(
      card(
        [item.kind, item.product, item.requiresStepUp ? "step-up" : null],
        item.summary,
        [item.requester, item.requestedAt].filter(Boolean).join(" · ")
      )
    );
  }
  body.append(el("p", "note", "承認・却下は Security Agent で実行"));
}

function renderActivity() {
  const body = document.getElementById("activity-body");
  body.replaceChildren();
  const auditConnected = Boolean(state.activity?.connected);
  const eventsConnected = Boolean(state.crossProductEvents?.connected);
  if (!auditConnected && !eventsConnected) {
    body.append(el("div", "empty", "サインイン後に確認できます"));
    return;
  }
  const items = [
    ...(auditConnected ? state.activity.items : []),
    ...(eventsConnected ? state.crossProductEvents.items : []),
  ];
  if (items.length === 0) {
    body.append(el("div", "empty", "活動はありません"));
    return;
  }
  for (const item of items) {
    body.append(
      card([item.kind, item.product], item.summary, [item.actor, item.at].filter(Boolean).join(" · "))
    );
  }
}

function renderSettings() {
  const body = document.getElementById("settings-body");
  const focusedThemeOpt =
    document.activeElement instanceof HTMLElement && body.contains(document.activeElement)
      ? document.activeElement.dataset.themeOpt || null
      : null;
  body.replaceChildren();
  const themeCard = el("div", "card");
  themeCard.append(el("span", "tag", "外観"));
  const themeRow = el("div", "theme-switcher");
  const currentTheme = readTheme();
  const themeButtons = [];
  for (const opt of [
    { id: "system", label: "システム" },
    { id: "light", label: "ライト" },
    { id: "dark", label: "ダーク" },
  ]) {
    const btn = el("button", `filter-chip${currentTheme === opt.id ? " active" : ""}`, opt.label);
    btn.type = "button";
    btn.dataset.themeOpt = opt.id;
    btn.setAttribute("aria-pressed", currentTheme === opt.id ? "true" : "false");
    btn.addEventListener("click", () => {
      applyTheme(opt.id);
      for (const item of themeButtons) {
        const selected = item.id === opt.id;
        item.btn.classList.toggle("active", selected);
        item.btn.setAttribute("aria-pressed", selected ? "true" : "false");
      }
    });
    themeButtons.push({ id: opt.id, btn });
    themeRow.append(btn);
  }
  themeCard.append(themeRow);
  body.append(themeCard);
  if (focusedThemeOpt) {
    themeButtons.find((item) => item.id === focusedThemeOpt)?.btn.focus();
  }
  body.append(card(["ローカル専用"], "稼働確認はループバック先のヘルス確認のみ行い、認証情報は送信しません。「認証必要」は応答あり・未検証を示します。監査・承認情報の取得は行いません。"));
  body.append(card(["製品"], `${state.products.length}件`));
  for (const product of state.products) {
    const meta = product.implemented
      ? [product.url || "URL未設定", statusDetail(product)].join(" · ")
      : "未実装";
    body.append(
      card(
        [statusLabel(product)],
        product.name,
        meta
      )
    );
  }
}

function syncModalInert() {
  const modalOpen = paletteOpen || guideOpen;
  document.body.classList.toggle("palette-open", modalOpen);
  const app = document.getElementById("app");
  const dock = document.getElementById("dock");
  if (app) app.inert = modalOpen;
  if (dock) dock.inert = modalOpen;
}

function openLaunchGuide(name, url) {
  closePalette();
  lastFocused = document.activeElement;
  guideOpen = true;
  guideUrlValue = url;
  syncModalInert();
  document.getElementById("guide-title").textContent = `${name} を直接開く`;
  document.getElementById("guide-body").textContent =
    `${name} は保護のため別オリジンからのリンク遷移を拒否します。URL をコピーし、新しいタブのアドレスバーから開いてください。`;
  document.getElementById("guide-url").textContent = url;
  const copyBtn = document.getElementById("guide-copy");
  copyBtn.textContent = "URL をコピー";
  const actions = document.getElementById("guide-actions");
  actions.replaceChildren();
  if (state?.homeUrl) {
    const link = el("a", "", "認証付き HOME を開く");
    link.href = state.homeUrl;
    if (state.remote) link.rel = "noreferrer";
    actions.append(link);
  }
  document.getElementById("launch-guide-backdrop").hidden = false;
  copyBtn.focus();
}

function closeLaunchGuide() {
  if (!guideOpen) return;
  guideOpen = false;
  syncModalInert();
  document.getElementById("launch-guide-backdrop").hidden = true;
  if (lastFocused && typeof lastFocused.focus === "function") {
    lastFocused.focus();
  }
  lastFocused = null;
}

function executeCommand(item) {
  if (!item || item.disabled) return;
  if (item.kind === "product" && item.href) {
    if (item.directLinkBlocked) {
      openLaunchGuide(item.title, item.href);
      return;
    }
    saveRecent(item.id);
    closePalette();
    if (item.remote) {
      const a = document.createElement("a");
      a.href = item.href;
      a.rel = "noreferrer";
      a.click();
    } else {
      window.location.assign(item.href);
    }
    return;
  }
  if (item.kind === "link" && item.href) {
    closePalette();
    if (item.remote) {
      const a = document.createElement("a");
      a.href = item.href;
      a.rel = "noreferrer";
      a.click();
    } else {
      window.location.assign(item.href);
    }
    return;
  }
  if (item.kind === "view" && item.view) {
    closePalette();
    showView(item.view);
  }
}

function firstSelectableIndex(items) {
  const idx = items.findIndex((item) => !item.disabled);
  return idx >= 0 ? idx : 0;
}

function updateActiveOption(scroll = true) {
  const list = document.getElementById("palette-list");
  const input = document.getElementById("palette-input");
  const nodes = list.querySelectorAll(".palette-item");
  let activeId = "";
  nodes.forEach((node, idx) => {
    const isActive = idx === activeIndex;
    node.classList.toggle("active", isActive);
    node.setAttribute("aria-selected", isActive ? "true" : "false");
    if (isActive) {
      activeId = node.id;
      if (scroll) node.scrollIntoView({ block: "nearest" });
    }
  });
  if (activeId) input.setAttribute("aria-activedescendant", activeId);
  else input.removeAttribute("aria-activedescendant");
}

function renderPalette() {
  const input = document.getElementById("palette-input");
  const clearBtn = document.getElementById("palette-clear");
  const list = document.getElementById("palette-list");
  clearBtn.hidden = input.value.length === 0;

  paletteResults = searchCommands(state || { products: [] }, input.value, readRecent());
  activeIndex = firstSelectableIndex(paletteResults.flatItems);
  list.replaceChildren();

  if (paletteResults.flatItems.length === 0) {
    list.append(el("div", "empty", "見つかりませんでした"));
    input.removeAttribute("aria-activedescendant");
    return;
  }

  let flatIdx = 0;
  for (const group of paletteResults.groups) {
    list.append(el("div", "palette-group-label", group.label));
    for (const item of group.items) {
      const idx = flatIdx++;
      const isLink = Boolean(
        (item.kind === "product" || item.kind === "link") &&
          item.href &&
          !item.disabled &&
          !item.directLinkBlocked
      );
      const row = el(isLink ? "a" : "button", "palette-item");
      row.id = `palette-opt-${idx}`;
      row.setAttribute("role", "option");
      if (isLink) {
        row.href = item.href;
        if (item.remote) row.rel = "noreferrer";
      } else {
        row.type = "button";
      }
      if (item.disabled) {
        row.classList.add("disabled");
        row.setAttribute("aria-disabled", "true");
      }

      const iconWrap = el("span", "palette-item-icon");
      iconWrap.innerHTML = iconSvg(item.icon);
      if (item.kind === "product" && item.status !== "unimplemented") {
        iconWrap.append(el("span", `status-dot ${item.status}`));
      }

      const main = el("span", "palette-item-main");
      main.append(el("span", "palette-item-title", item.title));
      if (item.subtitle) main.append(el("span", "palette-item-sub", item.subtitle));

      const right = el("span", "palette-item-right");
      if (item.attention > 0) {
        right.append(el("span", "badge", String(item.attention)));
      }

      row.append(iconWrap, main, right);
      row.addEventListener("pointermove", () => {
        if (activeIndex !== idx) {
          activeIndex = idx;
          updateActiveOption(false);
        }
      });
      row.addEventListener("click", (event) => {
        if (item.disabled) {
          event.preventDefault();
          return;
        }
        if (isLink) {
          if (item.kind === "product") saveRecent(item.id);
          closePalette();
          return;
        }
        event.preventDefault();
        executeCommand(item);
      });
      list.append(row);
    }
  }
  updateActiveOption(false);
}

function openPalette(initialQuery = "") {
  if (paletteOpen) {
    document.getElementById("palette-input").focus();
    return;
  }
  lastFocused = document.activeElement;
  paletteOpen = true;
  syncModalInert();
  const backdrop = document.getElementById("palette-backdrop");
  const input = document.getElementById("palette-input");
  backdrop.hidden = false;
  input.value = initialQuery;
  renderPalette();
  input.focus();
}

function closePalette() {
  if (!paletteOpen) return;
  paletteOpen = false;
  syncModalInert();
  document.getElementById("palette-backdrop").hidden = true;
  if (lastFocused && typeof lastFocused.focus === "function") {
    lastFocused.focus();
  }
  lastFocused = null;
}

function moveActive(delta) {
  const total = paletteResults.flatItems.length;
  if (total === 0) return;
  activeIndex = (activeIndex + delta + total) % total;
  updateActiveOption(true);
}

function isTypingTarget(target) {
  if (!target) return false;
  return Boolean(
    target.isContentEditable ||
      target.tagName === "INPUT" ||
      target.tagName === "TEXTAREA" ||
      target.tagName === "SELECT"
  );
}

function render() {
  renderHome();
  renderApprovals();
  renderActivity();
  renderSettings();
  if (paletteOpen) renderPalette();
}

async function load() {
  try {
    const res = await fetch("/api/state");
    if (!res.ok) throw new Error("Launcher state unavailable");
    state = await res.json();
  } catch {
    state = {
      products: [],
      approvals: { connected: false, items: [] },
      activity: { connected: false, items: [] },
      security: { configured: false },
    };
  }
  render();
}

// Hydrate inline SVG icons.
document.querySelectorAll("[data-icon]").forEach((node) => {
  node.innerHTML = iconSvg(node.dataset.icon);
});

// Show Ctrl+K on non-Apple platforms.
if (!/Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent || "")) {
  document.getElementById("search-kbd").textContent = "Ctrl K";
}

// Dock navigation.
document.querySelectorAll(".dock-item").forEach((item) => {
  item.addEventListener("click", () => {
    closeLaunchGuide();
    if (item.dataset.action === "search") {
      openPalette();
      return;
    }
    if (item.dataset.view) {
      closePalette();
      showView(item.dataset.view);
    }
  });
});

// Home quick-search trigger & filter chips.
document.getElementById("quick-search-trigger").addEventListener("click", () => openPalette());
document.getElementById("widget-approve").addEventListener("click", () => showView("approvals"));
document.querySelectorAll(".filter-chip").forEach((chip) => {
  chip.addEventListener("click", () => {
    homeFilter = chip.dataset.filter || "all";
    document.querySelectorAll(".filter-chip").forEach((btn) => {
      const active = btn.dataset.filter === homeFilter;
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-pressed", active ? "true" : "false");
    });
    if (state) renderHome();
  });
});

// Palette events.
const paletteBackdrop = document.getElementById("palette-backdrop");
const paletteInput = document.getElementById("palette-input");
paletteBackdrop.addEventListener("click", (event) => {
  if (event.target === paletteBackdrop) closePalette();
});
document.getElementById("palette-close").addEventListener("click", closePalette);
document.getElementById("palette-clear").addEventListener("click", () => {
  paletteInput.value = "";
  renderPalette();
  paletteInput.focus();
});
paletteInput.addEventListener("input", () => renderPalette());
paletteInput.addEventListener("keydown", (event) => {
  if (event.isComposing || event.keyCode === 229) return;
  if (event.key === "ArrowDown" || (event.ctrlKey && event.key === "n")) {
    event.preventDefault();
    moveActive(1);
  } else if (event.key === "ArrowUp" || (event.ctrlKey && event.key === "p")) {
    event.preventDefault();
    moveActive(-1);
  } else if (event.key === "Home") {
    event.preventDefault();
    activeIndex = 0;
    updateActiveOption(true);
  } else if (event.key === "End") {
    event.preventDefault();
    activeIndex = Math.max(0, paletteResults.flatItems.length - 1);
    updateActiveOption(true);
  } else if (event.key === "Enter") {
    event.preventDefault();
    const item = paletteResults.flatItems[activeIndex];
    if (item && !item.disabled) executeCommand(item);
  } else if (event.key === "Escape") {
    event.preventDefault();
    closePalette();
  }
});

// Launch guide events.
const guideBackdrop = document.getElementById("launch-guide-backdrop");
guideBackdrop.addEventListener("click", (event) => {
  if (event.target === guideBackdrop) closeLaunchGuide();
});
document.getElementById("guide-close").addEventListener("click", closeLaunchGuide);
document.getElementById("guide-copy").addEventListener("click", async () => {
  const btn = document.getElementById("guide-copy");
  try {
    await navigator.clipboard.writeText(guideUrlValue);
    btn.textContent = "コピーしました";
  } catch {
    btn.textContent = "手動でコピー";
  }
});

// Global keyboard shortcuts: Cmd/Ctrl+K or "/" opens quick search; Esc closes.
document.addEventListener("keydown", (event) => {
  const mod = event.metaKey || event.ctrlKey;
  if (mod && event.key.toLowerCase() === "k") {
    event.preventDefault();
    if (guideOpen) closeLaunchGuide();
    if (paletteOpen) closePalette();
    else openPalette();
    return;
  }
  if (!paletteOpen && !guideOpen && event.key === "/" && !mod && !event.altKey && !isTypingTarget(event.target)) {
    event.preventDefault();
    openPalette();
    return;
  }
  if (event.key === "Escape" && !event.isComposing && event.keyCode !== 229) {
    if (guideOpen) {
      event.preventDefault();
      closeLaunchGuide();
    } else if (paletteOpen) {
      event.preventDefault();
      closePalette();
    }
  }
});

// Support PWA shortcut launch params (?action=search, ?view=approvals).
const initialParams = new URLSearchParams(window.location.search);
const initialView = initialParams.get("view");
if (initialView) showView(initialView);
if (initialParams.get("action") === "search") {
  openPalette();
}

// Register PWA service worker on secure contexts / loopback.
if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("/sw.js").catch(() => {});
}

load();
setInterval(load, 30000);
