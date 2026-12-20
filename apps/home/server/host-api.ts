import type { IncomingMessage, ServerResponse } from "node:http";
import {
  HOME_API_PREFIX,
  HOST_ID_PATTERN,
  validateHostApprovalInput,
  validateHostChangeInput,
  validateHostRegistrationInput,
  validateHostRevokeRequestInput,
  type HomeAuthMode,
  type HomeAuthSession,
} from "@devmoter/contracts";
import { sendJson } from "./http.ts";
import { HostRegistry, HostRegistryError, type HostRegistryErrorCode } from "./host-registry.ts";
import { isJsonRequest, matchesHomeBrowserOrigin } from "./public-origin.ts";
import type { HomeAuth } from "./home-auth.ts";

const MAX_BODY = 16 * 1024;
const HOSTS_PATH = `${HOME_API_PREFIX}/hosts`;

interface HostApiDeps {
  registry: HostRegistry;
  auth: Pick<HomeAuth, "check">;
}

type OwnerIdentity = { id: string; user: string };

function ownerSession(session: HomeAuthSession | null): OwnerIdentity | null {
  if (!session) return null;
  if (session.state !== "active" || session.current !== true || session.thisDevice !== true || session.suspicious !== false) return null;
  if (!session.user || !session.id) return null;
  return { id: session.id, user: session.user };
}

function registryStatus(code: HostRegistryErrorCode): number {
  switch (code) {
    case "host-not-found": return 404;
    case "host-owner-mismatch": return 403;
    case "credential-ref-in-use":
    case "approval-not-found":
    case "approval-mismatch":
    case "approval-expired":
    case "host-not-approved": return 409;
    case "invalid-host": return 400;
  }
}

async function readJsonBody(req: IncomingMessage): Promise<{ ok: true; value: unknown } | { ok: false; status: number; error: string }> {
  if (Number(req.headers["content-length"] ?? 0) > MAX_BODY) return { ok: false, status: 413, error: "body-too-large" };
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    const bytes = Buffer.from(chunk as Buffer);
    size += bytes.length;
    if (size > MAX_BODY) return { ok: false, status: 413, error: "body-too-large" };
    chunks.push(bytes);
  }
  try {
    return { ok: true, value: JSON.parse(Buffer.concat(chunks).toString("utf8")) as unknown };
  } catch {
    return { ok: false, status: 400, error: "invalid-json" };
  }
}

/**
 * HOME owner API for multi-host registration. Every mutation is owner-bound,
 * same-origin JSON, requires an explicit approval request, and approval
 * re-authorizes the owner session once more before applying anything.
 */
export async function handleHostApi(
  req: IncomingMessage,
  res: ServerResponse,
  pathname: string,
  initialSession: HomeAuthSession | null,
  authMode: HomeAuthMode,
  deps: HostApiDeps
): Promise<boolean> {
  if (pathname !== HOSTS_PATH && !pathname.startsWith(`${HOSTS_PATH}/`)) return false;
  const method = req.method ?? "GET";
  const respond = (status: number, body: unknown) => {
    if (method === "HEAD") {
      res.statusCode = status;
      res.setHeader("Content-Type", "application/json; charset=utf-8");
      res.setHeader("Cache-Control", "no-store");
      res.end();
    } else {
      sendJson(res, status, body);
    }
    return true;
  };

  if (authMode !== "required") return respond(401, { error: "owner-sign-in-required" });
  if (!initialSession) return respond(401, { error: "owner-sign-in-required" });
  const owner = ownerSession(initialSession);
  if (!owner) return respond(403, { error: "owner-session-denied" });

  const suffix = pathname === HOSTS_PATH ? "" : pathname.slice(HOSTS_PATH.length + 1);
  const segments = suffix === "" ? [] : suffix.split("/");
  if (segments.some((segment) => segment.length === 0)) return respond(404, { error: "not-found" });

  if (segments.length === 0) {
    if (method === "GET" || method === "HEAD") {
      return respond(200, { hosts: deps.registry.list(owner.user) });
    }
    if (method !== "POST") {
      res.setHeader("Allow", "GET, POST");
      return respond(405, { error: "method-not-allowed" });
    }
    if (!isJsonRequest(req) || !matchesHomeBrowserOrigin(req, true)) return respond(403, { error: "cross-origin-refused" });
    const raw = await readJsonBody(req);
    if (!raw.ok) return respond(raw.status, { error: raw.error });
    const input = validateHostRegistrationInput(raw.value);
    if (!input.ok) return respond(400, { error: "invalid-request" });
    try {
      const created = deps.registry.register(owner.user, input.value);
      return respond(201, created);
    } catch (error) {
      if (error instanceof HostRegistryError) return respond(registryStatus(error.code), { error: error.code });
      return respond(500, { error: "host-operation-failed" });
    }
  }

  if (segments.length !== 2) return respond(404, { error: "not-found" });
  const hostId = segments[0] ?? "";
  const action = segments[1] ?? "";
  if (!["approve", "change", "revoke"].includes(action)) return respond(404, { error: "not-found" });
  if (method !== "POST") {
    res.setHeader("Allow", "POST");
    return respond(405, { error: "method-not-allowed" });
  }
  if (!HOST_ID_PATTERN.test(hostId)) return respond(404, { error: "host-not-found" });
  if (!isJsonRequest(req) || !matchesHomeBrowserOrigin(req, true)) return respond(403, { error: "cross-origin-refused" });

  const existing = deps.registry.lookup(hostId);
  if (!existing) return respond(404, { error: "host-not-found" });
  if (existing.owner !== owner.user) return respond(403, { error: "host-owner-mismatch" });

  const raw = await readJsonBody(req);
  if (!raw.ok) return respond(raw.status, { error: raw.error });

  if (action === "approve") {
    const input = validateHostApprovalInput(raw.value);
    if (!input.ok) return respond(400, { error: "invalid-request" });
    // Re-authorize the owner once more at approval time instead of trusting the first check.
    const current = await deps.auth.check(req);
    if (current === "none") return respond(401, { error: "owner-sign-in-required" });
    if (current === "unavailable") return respond(503, { error: "auth-unavailable" });
    const reauthorized = ownerSession(current);
    if (!reauthorized || reauthorized.id !== owner.id || reauthorized.user !== owner.user) {
      return respond(403, { error: "owner-session-denied" });
    }
    try {
      const host = deps.registry.approve(owner.user, hostId, input.value.approvalId);
      return respond(200, { host });
    } catch (error) {
      if (error instanceof HostRegistryError) return respond(registryStatus(error.code), { error: error.code });
      return respond(500, { error: "host-operation-failed" });
    }
  }

  if (action === "change") {
    const input = validateHostChangeInput(raw.value);
    if (!input.ok) return respond(400, { error: "invalid-request" });
    try {
      return respond(200, deps.registry.requestChange(owner.user, hostId, input.value));
    } catch (error) {
      if (error instanceof HostRegistryError) return respond(registryStatus(error.code), { error: error.code });
      return respond(500, { error: "host-operation-failed" });
    }
  }

  const input = validateHostRevokeRequestInput(raw.value);
  if (!input.ok) return respond(400, { error: "invalid-request" });
  try {
    return respond(200, deps.registry.requestRevoke(owner.user, hostId, input.value.reason));
  } catch (error) {
    if (error instanceof HostRegistryError) return respond(registryStatus(error.code), { error: error.code });
    return respond(500, { error: "host-operation-failed" });
  }
}
