import { request } from "node:http";
import { Readable } from "node:stream";
import { isLoopbackHost } from "../server/loopback.ts";

// Node fetch may overwrite Host with the loopback destination. Use an explicit
// HTTP request to preserve the configured real public authority. No redirects.
export const loopbackFetch: typeof fetch = async (input, init = {}) => {
  const url = new URL(String(input));
  if (url.protocol !== "http:" || !isLoopbackHost(url.hostname) || url.username || url.password) throw new Error("Invalid loopback endpoint");
  const headers = Object.fromEntries(new Headers(init.headers).entries());
  return new Promise<Response>((resolve, reject) => {
    const req = request(url, { method: init.method, headers, signal: init.signal ?? undefined, setHost: false }, upstream => {
      const h = new Headers();
      for (let i = 0; i < upstream.rawHeaders.length; i += 2) {
        const name = upstream.rawHeaders[i], value = upstream.rawHeaders[i + 1];
        if (name !== undefined && value !== undefined) h.append(name, value);
      }
      const status = upstream.statusCode ?? 502;
      if ([204, 205, 304].includes(status)) { upstream.resume(); resolve(new Response(null, { status, headers: h })); return; }
      resolve(new Response(Readable.toWeb(upstream) as ReadableStream<Uint8Array>, { status, headers: h }));
    });
    req.on("error", reject);
    req.end(typeof init.body === "string" ? init.body : undefined);
  });
};
