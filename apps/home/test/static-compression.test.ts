import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { brotliDecompressSync, gunzipSync } from "node:zlib";
import { createStaticHandler, negotiateEncoding } from "../server/static.ts";

test("encoding negotiation honours q values and wildcards", () => {
  assert.equal(negotiateEncoding("gzip, deflate, br, zstd"), "br");
  assert.equal(negotiateEncoding("gzip"), "gzip");
  assert.equal(negotiateEncoding("br;q=0, gzip"), "gzip");
  assert.equal(negotiateEncoding("br;q=0.5, gzip;q=1.0"), "gzip");
  assert.equal(negotiateEncoding("*"), "br");
  assert.equal(negotiateEncoding("identity"), null);
  assert.equal(negotiateEncoding(undefined), null);
});

test("built assets are compressed once, and only when it helps", async () => {
  const dir = mkdtempSync(path.join(tmpdir(), "home-static-"));
  const script = "export const value = 'DevMoter';\n".repeat(2000);
  mkdirSync(path.join(dir, "assets"));
  writeFileSync(path.join(dir, "assets/app.js"), script);
  writeFileSync(path.join(dir, "assets/small.js"), "1;");
  writeFileSync(path.join(dir, "assets/image.png"), Buffer.alloc(4096));
  const serve = createStaticHandler(dir);
  const server = http.createServer((req, res) => void serve(req, res));
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  const get = (url: string, encoding?: string, method = "GET") => new Promise<{ headers: http.IncomingHttpHeaders; body: Buffer }>((resolve, reject) => {
    http.request({ host: "127.0.0.1", port, path: url, method, headers: encoding ? { "accept-encoding": encoding } : {} }, (res) => {
      const chunks: Buffer[] = [];
      res.on("data", (chunk: Buffer) => chunks.push(chunk));
      res.on("end", () => resolve({ headers: res.headers, body: Buffer.concat(chunks) }));
    }).on("error", reject).end();
  });
  try {
    const br = await get("/assets/app.js", "gzip, br");
    assert.equal(br.headers["content-encoding"], "br");
    assert.equal(br.headers.vary, "Accept-Encoding");
    assert.equal(br.headers["content-type"], "text/javascript; charset=utf-8");
    assert.equal(Number(br.headers["content-length"]), br.body.length);
    assert.ok(br.body.length < script.length / 10);
    assert.equal(brotliDecompressSync(br.body).toString(), script);
    assert.equal(gunzipSync((await get("/assets/app.js", "gzip")).body).toString(), script);

    const plain = await get("/assets/app.js");
    assert.equal(plain.headers["content-encoding"], undefined);
    assert.equal(plain.headers.vary, "Accept-Encoding");
    assert.equal(plain.body.toString(), script);

    const head = await get("/assets/app.js", "br", "HEAD");
    assert.equal(head.headers["content-length"], br.headers["content-length"]);
    assert.equal(head.body.length, 0);

    assert.equal((await get("/assets/small.js", "br")).headers["content-encoding"], undefined);
    assert.equal((await get("/assets/image.png", "br")).headers["content-encoding"], undefined);

    writeFileSync(path.join(dir, "assets/app.js"), script + "// rebuilt");
    assert.match(brotliDecompressSync((await get("/assets/app.js", "br")).body).toString(), /rebuilt$/);
  } finally {
    server.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
