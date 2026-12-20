import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const host = "127.0.0.1";
const staticFiles = new Map([
  ["/", ["index.html", "text/html; charset=utf-8"]],
  ["/index.html", ["index.html", "text/html; charset=utf-8"]],
  ["/app.js", ["app.js", "text/javascript; charset=utf-8"]],
  ["/search.mjs", ["search.mjs", "text/javascript; charset=utf-8"]],
  ["/style.css", ["style.css", "text/css; charset=utf-8"]],
  ["/manifest.webmanifest", ["manifest.webmanifest", "application/manifest+json"]],
  ["/icon.svg", ["icon.svg", "image/svg+xml"]],
  ["/sw.js", ["sw.js", "text/javascript; charset=utf-8"]],
]);
const registry = parseLauncherRegistry(JSON.parse(await readFile(new URL("./registry.json", import.meta.url), "utf8")));

function parseHealthPath(value) {
  if (typeof value !== "string" || value.length === 0 || value.length > 128) return null;
  if (!value.startsWith("/") || value.startsWith("//")) return null;
  if (/[\s\x00-\x1f\x7f]/.test(value)) return null;
  if (value.includes("://")) return null;
  return value;
}

/** Keep bad or repeated shortcut metadata from hiding valid local tiles. URLs are still checked separately. */
export function parseLauncherRegistry(document) {
  const products = [];
  const seen = new Set();
  const rows = Array.isArray(document?.products) ? document.products : [];
  const slug = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
  for (const row of rows) {
    if (!row || typeof row !== "object" || Array.isArray(row)) continue;
    const { id, name, icon, implemented, url, healthPath } = row;
    const label = typeof name === "string" ? name.replace(/[\x00-\x1f\x7f]/g, " ").trim().slice(0, 64) : "";
    if (typeof id !== "string" || id.length > 64 || !slug.test(id) || seen.has(id) ||
        typeof icon !== "string" || icon.length > 32 || !slug.test(icon) ||
        typeof implemented !== "boolean" || !label) continue;
    seen.add(id);
    products.push({
      id, name: label, icon, implemented,
      url: implemented && typeof url === "string" ? url : null,
      healthPath: implemented ? parseHealthPath(healthPath) : null,
    });
  }
  return products;
}

export function readPorts(env = process.env) {
  const port = (name, fallback) => {
    const raw = env[name]?.trim() ?? fallback;
    if (!/^\d{1,5}$/.test(raw) || Number(raw) < 1 || Number(raw) > 65_535) {
      throw new Error(`${name} must be a TCP port from 1 to 65535`);
    }
    return Number(raw);
  };
  const launcherPort = port("DEVMOTER_HOME_SCREEN_PORT", "8791");
  const homePort = port("DEVMOTER_HOME_PORT", "8790");
  if (launcherPort === homePort) throw new Error("The launcher and HOME require distinct ports");
  return { launcherPort, homePort };
}

function loopbackUrl(value) {
  try {
    const url = new URL(value);
    if (!["http:", "https:"].includes(url.protocol) || url.hostname !== host || url.username || url.password) return null;
    return url.href;
  } catch {
    return null;
  }
}

export function configuredState(homePort) {
  const products = registry.map(({ id, name, icon, implemented, url, healthPath }) => ({
    id, name, icon, implemented,
    url: implemented ? loopbackUrl(url) : null,
    healthPath: implemented ? healthPath : null,
    status: "unknown",
    statusReason: "not_probed",
    httpStatus: null,
    checkedAt: null,
    attention: 0,
    directLinkBlocked: false,
  }));
  return {
    products,
    homeUrl: loopbackUrl(`http://${host}:${homePort}/`),
    remote: false,
    approvals: { connected: false, items: [] },
    activity: { connected: false, items: [] },
    crossProductEvents: { connected: false, items: [] },
  };
}

export async function probeProduct(product, { fetchImpl = globalThis.fetch, timeoutMs = 800 } = {}) {
  if (!product?.implemented) {
    return { status: "unknown", statusReason: "not_implemented", httpStatus: null, checkedAt: null };
  }
  const safeUrl = loopbackUrl(product.url);
  const healthPath = parseHealthPath(product.healthPath);
  if (!safeUrl || !healthPath) {
    return { status: "unknown", statusReason: "no_health_endpoint", httpStatus: null, checkedAt: null };
  }
  const probeUrl = new URL(healthPath, new URL(safeUrl).origin).href;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const checkedAt = new Date().toISOString();
  try {
    const res = await fetchImpl(probeUrl, {
      method: "GET",
      redirect: "error",
      signal: controller.signal,
    });
    const httpStatus = res.status;
    if (httpStatus >= 200 && httpStatus < 300) {
      return { status: "running", statusReason: "ok", httpStatus, checkedAt };
    }
    if (httpStatus === 401 || httpStatus === 403) {
      return { status: "auth-required", statusReason: "auth_required", httpStatus, checkedAt };
    }
    return { status: "degraded", statusReason: `http_${httpStatus}`, httpStatus, checkedAt };
  } catch (err) {
    const code = err?.cause?.code ?? err?.code;
    if (code === "ECONNREFUSED") {
      return { status: "stopped", statusReason: "connection_refused", httpStatus: null, checkedAt };
    }
    if (err?.name === "AbortError" || err?.name === "TimeoutError" || controller.signal.aborted) {
      return { status: "unknown", statusReason: "timeout", httpStatus: null, checkedAt };
    }
    return { status: "unknown", statusReason: "unreachable", httpStatus: null, checkedAt };
  } finally {
    clearTimeout(timer);
  }
}

export async function probedState(homePort, options = {}) {
  const base = configuredState(homePort);
  const products = await Promise.all(
    base.products.map(async (product) => ({
      ...product,
      ...(await probeProduct(product, options)),
    }))
  );
  return { ...base, products };
}

export function createLauncher(homePort, options = {}) {
  return createServer(async (req, res) => {
    const authority = req.headers.host;
    const boundPort = req.socket.localPort;
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("Content-Security-Policy",
      "default-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'");
    if (authority !== `127.0.0.1:${boundPort}` && authority !== `localhost:${boundPort}`) {
      res.writeHead(421).end();
      return;
    }
    if (req.method !== "GET") {
      res.writeHead(405, { Allow: "GET" }).end();
      return;
    }
    // Only origin-form requests are accepted. Health probes are loopback-only and credential-free.
    if (!req.url?.startsWith("/") || req.url.startsWith("//")) {
      res.writeHead(400).end();
      return;
    }
    const pathname = req.url.split("?", 1)[0];
    if (pathname === "/api/state") {
      const body = JSON.stringify(await probedState(homePort, options));
      res.writeHead(200, { "Cache-Control": "no-store", "Content-Type": "application/json; charset=utf-8" }).end(body);
      return;
    }
    const file = staticFiles.get(pathname);
    if (!file) {
      res.writeHead(404).end();
      return;
    }
    try {
      const bytes = await readFile(new URL(`./public/${file[0]}`, import.meta.url));
      res.writeHead(200, { "Cache-Control": "no-cache", "Content-Type": file[1] }).end(bytes);
    } catch {
      res.writeHead(500).end();
    }
  });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { launcherPort, homePort } = readPorts();
  createLauncher(homePort).listen(launcherPort, host, () =>
    console.log(`DevMoter HOME launcher: http://${host}:${launcherPort}/`));
}
