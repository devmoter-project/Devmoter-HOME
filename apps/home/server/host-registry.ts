import { randomBytes, timingSafeEqual } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import {
  HOST_APPROVAL_ID_PATTERN,
  HOST_APPROVAL_TTL_MS,
  HOST_MAX_ENDPOINTS,
  evaluateHostTrust,
  isHostTrustPresentation,
  validateHomeHostRegistryFile,
  validateHomeHostRecord,
  type HomeHostRecord,
  type HomeHostRegistryFile,
  type HostChangeInput,
  type HostCredentialRef,
  type HostEndpoint,
  type HostPendingChange,
  type HostRegistrationInput,
  type HostTrustDecision,
} from "@devmoter/contracts";

export const HOSTS_FILE_ENV = "DEVMOTER_HOME_HOSTS_FILE";

/** The registry defaults to the owner's HOME config directory; never a world-readable location. */
export function hostRegistryFile(env: NodeJS.ProcessEnv): string {
  return env[HOSTS_FILE_ENV]?.trim() || join(homedir(), ".config", "devmoter-home", "hosts.json");
}

export type HostRegistryErrorCode =
  | "host-not-found"
  | "host-owner-mismatch"
  | "credential-ref-in-use"
  | "approval-not-found"
  | "approval-mismatch"
  | "approval-expired"
  | "host-not-approved"
  | "invalid-host";

export class HostRegistryError extends Error {
  readonly code: HostRegistryErrorCode;
  constructor(code: HostRegistryErrorCode) {
    super(code);
    this.name = "HostRegistryError";
    this.code = code;
  }
}

export interface HostRegistryOptions {
  file: string | null;
  now?: () => Date;
}

function cloneHost(host: HomeHostRecord): HomeHostRecord {
  return JSON.parse(JSON.stringify(host)) as HomeHostRecord;
}

function newHostId(): string {
  return `host-${randomBytes(16).toString("hex")}`;
}

function newApprovalId(): string {
  return `approval-${randomBytes(16).toString("hex")}`;
}

function newEndpointId(): string {
  return `endpoint-${randomBytes(8).toString("hex")}`;
}

function makeEndpoint(origin: string, approvedBy: string, approvedAt: string): HostEndpoint {
  return { id: newEndpointId(), origin, approvedBy, approvedAt };
}

function sameApprovalId(expected: string, presented: string): boolean {
  if (!HOST_APPROVAL_ID_PATTERN.test(presented)) return false;
  const left = Buffer.from(expected);
  const right = Buffer.from(presented);
  return left.length === right.length && timingSafeEqual(left, right);
}

/**
 * Owner-bound remote host registry. A new registration, an endpoint or
 * credential change, and a revocation each create a pending approval that only
 * the same owner can approve for a short time window. All trust decisions
 * fail closed when the record is missing, unapproved, revoked or mismatched.
 */
export class HostRegistry {
  private readonly file: string | null;
  private readonly now: () => Date;
  private readonly hosts: HomeHostRecord[] = [];

  constructor(options: HostRegistryOptions) {
    this.file = options.file;
    this.now = options.now ?? (() => new Date());
    if (!this.file || !existsSync(this.file)) return;
    try {
      const parsed: unknown = JSON.parse(readFileSync(this.file, "utf8"));
      if (validateHomeHostRegistryFile(parsed).length > 0) return;
      const file = parsed as HomeHostRegistryFile;
      this.hosts.push(...file.hosts.map(cloneHost));
    } catch {
      // A corrupt registry fails closed: no host is trusted until it is fixed.
    }
  }

  private persist(): void {
    if (!this.file) return;
    const data: HomeHostRegistryFile = { schemaVersion: 1, hosts: this.hosts };
    if (validateHomeHostRegistryFile(data).length > 0) throw new HostRegistryError("invalid-host");
    mkdirSync(dirname(this.file), { recursive: true, mode: 0o700 });
    const tmp = `${this.file}.tmp-${randomBytes(4).toString("hex")}`;
    writeFileSync(tmp, `${JSON.stringify(data, null, 2)}\n`, { mode: 0o600 });
    renameSync(tmp, this.file);
  }

  private assertValid(host: HomeHostRecord): void {
    if (validateHomeHostRecord(host).length > 0) throw new HostRegistryError("invalid-host");
  }

  private requireOwned(owner: string, hostId: string): HomeHostRecord {
    const host = this.hosts.find((item) => item.hostId === hostId);
    if (!host) throw new HostRegistryError("host-not-found");
    if (host.owner !== owner) throw new HostRegistryError("host-owner-mismatch");
    return host;
  }

  private credentialInUse(ref: HostCredentialRef, exceptHostId: string | null): boolean {
    return this.hosts.some((host) => {
      if (host.hostId === exceptHostId) return false;
      const current = host.credentialRef.scheme === ref.scheme && host.credentialRef.reference === ref.reference;
      const pending = host.pendingChange?.credentialRef;
      const pendingMatch = pending !== undefined && pending.scheme === ref.scheme && pending.reference === ref.reference;
      return current || pendingMatch;
    });
  }

  list(owner: string): HomeHostRecord[] {
    return this.hosts.filter((host) => host.owner === owner).map(cloneHost);
  }

  lookup(hostId: string): HomeHostRecord | null {
    const host = this.hosts.find((item) => item.hostId === hostId);
    return host ? cloneHost(host) : null;
  }

  register(owner: string, input: HostRegistrationInput): { host: HomeHostRecord; approvalId: string } {
    if (input.endpoints.length === 0 || input.endpoints.length > HOST_MAX_ENDPOINTS) throw new HostRegistryError("invalid-host");
    if (this.credentialInUse(input.credentialRef, null)) throw new HostRegistryError("credential-ref-in-use");
    const nowIso = this.now().toISOString();
    const approvalId = newApprovalId();
    const record: HomeHostRecord = {
      hostId: newHostId(),
      owner,
      displayName: input.displayName,
      endpoints: [],
      credentialRef: { scheme: input.credentialRef.scheme, reference: input.credentialRef.reference },
      trustState: "pending-approval",
      pendingChange: {
        approvalId,
        kind: "register",
        requestedBy: owner,
        requestedAt: nowIso,
        expiresAt: new Date(this.now().getTime() + HOST_APPROVAL_TTL_MS).toISOString(),
        reason: input.reason,
        displayName: input.displayName,
        endpoints: [...input.endpoints],
        credentialRef: { scheme: input.credentialRef.scheme, reference: input.credentialRef.reference },
      },
      approval: null,
      revocation: null,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    this.assertValid(record);
    this.hosts.push(record);
    this.persist();
    return { host: cloneHost(record), approvalId };
  }

  approve(owner: string, hostId: string, approvalId: string): HomeHostRecord {
    const host = this.requireOwned(owner, hostId);
    const pending = host.pendingChange;
    if (!pending) throw new HostRegistryError("approval-not-found");
    if (!sameApprovalId(pending.approvalId, approvalId)) throw new HostRegistryError("approval-mismatch");
    if (Date.parse(pending.expiresAt) <= this.now().getTime()) throw new HostRegistryError("approval-expired");
    const nowIso = this.now().toISOString();
    if (pending.kind === "register") {
      if (!pending.endpoints || pending.endpoints.length === 0 || !pending.displayName || !pending.credentialRef) {
        throw new HostRegistryError("invalid-host");
      }
      if (this.credentialInUse(pending.credentialRef, host.hostId)) throw new HostRegistryError("credential-ref-in-use");
      host.displayName = pending.displayName;
      host.credentialRef = { scheme: pending.credentialRef.scheme, reference: pending.credentialRef.reference };
      host.endpoints = pending.endpoints.map((origin) => makeEndpoint(origin, owner, nowIso));
      host.trustState = "approved";
      host.approval = { approvedBy: owner, approvedAt: nowIso, reason: pending.reason };
    } else if (pending.kind === "change") {
      if (pending.credentialRef && this.credentialInUse(pending.credentialRef, host.hostId)) throw new HostRegistryError("credential-ref-in-use");
      if (pending.displayName !== undefined) host.displayName = pending.displayName;
      if (pending.credentialRef) host.credentialRef = { scheme: pending.credentialRef.scheme, reference: pending.credentialRef.reference };
      if (pending.endpoints && pending.endpoints.length > 0) host.endpoints = pending.endpoints.map((origin) => makeEndpoint(origin, owner, nowIso));
      host.trustState = "approved";
      host.approval = { approvedBy: owner, approvedAt: nowIso, reason: pending.reason };
    } else {
      host.trustState = "revoked";
      host.revocation = { revokedBy: owner, revokedAt: nowIso, reason: pending.reason };
    }
    host.pendingChange = null;
    host.updatedAt = nowIso;
    this.assertValid(host);
    this.persist();
    return cloneHost(host);
  }

  requestChange(owner: string, hostId: string, input: HostChangeInput): { host: HomeHostRecord; approvalId: string } {
    const host = this.requireOwned(owner, hostId);
    // A pending change may have expired; the owner can replace it with a fresh request.
    if (host.trustState !== "approved" && host.trustState !== "reauthorization-required") throw new HostRegistryError("host-not-approved");
    if (input.credentialRef && this.credentialInUse(input.credentialRef, host.hostId)) throw new HostRegistryError("credential-ref-in-use");
    const nowIso = this.now().toISOString();
    const approvalId = newApprovalId();
    const pending: HostPendingChange = {
      approvalId,
      kind: "change",
      requestedBy: owner,
      requestedAt: nowIso,
      expiresAt: new Date(this.now().getTime() + HOST_APPROVAL_TTL_MS).toISOString(),
      reason: input.reason,
      ...(input.displayName !== undefined ? { displayName: input.displayName } : {}),
      ...(input.endpoints !== undefined ? { endpoints: [...input.endpoints] } : {}),
      ...(input.credentialRef !== undefined ? { credentialRef: { scheme: input.credentialRef.scheme, reference: input.credentialRef.reference } } : {}),
    };
    host.pendingChange = pending;
    host.trustState = "reauthorization-required";
    host.updatedAt = nowIso;
    this.assertValid(host);
    this.persist();
    return { host: cloneHost(host), approvalId };
  }

  requestRevoke(owner: string, hostId: string, reason: string): { host: HomeHostRecord; approvalId: string } {
    const host = this.requireOwned(owner, hostId);
    if (host.trustState !== "approved" && host.trustState !== "reauthorization-required") throw new HostRegistryError("host-not-approved");
    const nowIso = this.now().toISOString();
    const approvalId = newApprovalId();
    host.pendingChange = {
      approvalId,
      kind: "revoke",
      requestedBy: owner,
      requestedAt: nowIso,
      expiresAt: new Date(this.now().getTime() + HOST_APPROVAL_TTL_MS).toISOString(),
      reason,
    };
    host.trustState = "reauthorization-required";
    host.updatedAt = nowIso;
    this.assertValid(host);
    this.persist();
    return { host: cloneHost(host), approvalId };
  }

  /** Trust is looked up by hostId only; display names and origins never select a host. */
  evaluateTrust(presented: unknown): HostTrustDecision {
    if (!isHostTrustPresentation(presented)) return { trusted: false, reason: "invalid-request" };
    const record = this.hosts.find((host) => host.hostId === presented.hostId) ?? null;
    return evaluateHostTrust(record, presented);
  }
}
