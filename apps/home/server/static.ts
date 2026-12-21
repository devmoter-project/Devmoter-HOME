import { createReadStream } from "node:fs";
import { readFile, realpath, stat } from "node:fs/promises";
import type { IncomingMessage, ServerResponse } from "node:http";
import path from "node:path";
import { promisify } from "node:util";
import { brotliCompress, constants, gzip } from "node:zlib";
import { applySecurityHeaders, CONTENT_SECURITY_POLICY, rejectForeignHost, sendJson } from "./http.ts";

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".ttf": "font/ttf",
  ".txt": "text/plain; charset=utf-8"
};

const COMPRESSIBLE = new Set([".html", ".js", ".css", ".svg", ".json", ".webmanifest", ".txt"]);
const MIN_COMPRESS_BYTES = 1024;
const MAX_COMPRESS_BYTES = 8 * 1024 * 1024;
const MAX_CACHED_BODIES = 64;
const brotli = promisify(brotliCompress);
const gzipAsync = promisify(gzip);

type Encoding = "br" | "gzip";

/** The best encoding the client accepts; `q=0` means refused. */
export function negotiateEncoding(header: string | string[] | undefined): Encoding | null {
  const accepted = new Map(String(header ?? "").toLowerCase().split(",").map((part) => {
    const [name = "", ...params] = part.trim().split(";");
    const q = params.map((param) => param.trim()).find((param) => param.startsWith("q="));
    return [name.trim(), q === undefined ? 1 : Number(q.slice(2)) || 0] as const;
  }));
  const q = (name: Encoding) => accepted.get(name) ?? accepted.get("*") ?? 0;
  if (q("br") > 0 && q("br") >= q("gzip")) return "br";
  return q("gzip") > 0 ? "gzip" : null;
}

/** Serves the built UI from distDir only; unknown extensions and paths outside distDir are refused. */
export function createStaticHandler(distDir: string, options: { allowedHosts?: ReadonlySet<string>; inlineStyles?: boolean; agentMount?: boolean } = {}) {
  const root = path.resolve(distDir);
  // Each built file is compressed once and kept; a rebuild changes size or mtime.
  const compressed = new Map<string, Promise<Buffer>>();
  const compress = (file: string, encoding: Encoding, version: string): Promise<Buffer> => {
    const key = `${encoding}\0${file}\0${version}`;
    let body = compressed.get(key);
    if (!body) {
      body = readFile(file).then((raw) => encoding === "br"
        ? brotli(raw, { params: { [constants.BROTLI_PARAM_QUALITY]: 9, [constants.BROTLI_PARAM_SIZE_HINT]: raw.length } })
        : gzipAsync(raw));
      body.catch(() => compressed.delete(key));
      compressed.set(key, body);
      if (compressed.size > MAX_CACHED_BODIES) compressed.delete(compressed.keys().next().value!);
    }
    return body;
  };
  return async function serveStatic(req: IncomingMessage, res: ServerResponse): Promise<void> {
    applySecurityHeaders(res, { csp: true });
    if (options.inlineStyles) res.setHeader("Content-Security-Policy", CONTENT_SECURITY_POLICY.replace("style-src 'self'", "style-src 'self' 'unsafe-inline'"));
    if (rejectForeignHost(req, res, options.allowedHosts)) return;
    if (req.method !== "GET" && req.method !== "HEAD") {
      res.setHeader("Allow", "GET, HEAD");
      sendJson(res, 405, { error: "method-not-allowed" });
      return;
    }
    let pathname: string;
    try {
      pathname = decodeURIComponent(new URL(req.url ?? "/", "http://localhost").pathname);
    } catch {
      sendJson(res, 400, { error: "bad-path" });
      return;
    }
    if (pathname.includes("\0")) {
      sendJson(res, 400, { error: "bad-path" });
      return;
    }
    if (options.agentMount) {
      const mount = "/apps/agent/";
      if (!pathname.startsWith(mount)) return sendJson(res, 404, { error: "not-found" });
      const relative = pathname.slice(mount.length);
      if (relative !== "" && relative !== "index.html" && relative !== "icon.svg" &&
          relative !== "manifest.webmanifest" && !/^assets\/[A-Za-z0-9_-][A-Za-z0-9_.-]*$/.test(relative)) {
        return sendJson(res, 404, { error: "not-found" });
      }
      res.setHeader("Content-Security-Policy", CONTENT_SECURITY_POLICY.replace("style-src 'self'", "style-src 'self' 'unsafe-inline'"));
      pathname = "/" + relative;
    }
    if (pathname === "/" || pathname === "") pathname = "/index.html";
    if (pathname === "/recovery" || pathname === "/recovery/") pathname = "/recovery.html";
    const file = path.resolve(root, `.${pathname}`);
    const type = TYPES[path.extname(file)];
    if (!file.startsWith(root + path.sep) || !type) {
      sendJson(res, 404, { error: "not-found" });
      return;
    }
    try {
      if (options.agentMount && !(await realpath(file)).startsWith((await realpath(root)) + path.sep)) {
        return sendJson(res, 404, { error: "not-found" });
      }
      const info = await stat(file);
      if (!info.isFile()) throw new Error("not a file");
      res.statusCode = 200;
      res.setHeader("Content-Type", type);
      res.setHeader("Cache-Control", pathname.startsWith("/assets/") ? "public, max-age=31536000, immutable" : "no-cache");
      const compressible = COMPRESSIBLE.has(path.extname(file)) && info.size >= MIN_COMPRESS_BYTES && info.size <= MAX_COMPRESS_BYTES;
      if (compressible) res.setHeader("Vary", "Accept-Encoding");
      const encoding = compressible ? negotiateEncoding(req.headers["accept-encoding"]) : null;
      if (encoding) {
        const body = await compress(file, encoding, `${info.size}:${info.mtimeMs}`);
        res.setHeader("Content-Encoding", encoding);
        res.setHeader("Content-Length", body.length);
        res.end(req.method === "HEAD" ? undefined : body);
        return;
      }
      res.setHeader("Content-Length", info.size);
      if (req.method === "HEAD") {
        res.end();
        return;
      }
      const stream = createReadStream(file);
      stream.on("error", () => res.destroy());
      stream.pipe(res);
    } catch {
      sendJson(res, 404, { error: "not-found" });
    }
  };
}
