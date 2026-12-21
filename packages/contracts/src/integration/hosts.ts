// Multi-host registration and trust contracts (#531). A host is identified by a
// stable server-generated hostId and bound to its owner; display names and
// endpoint addresses are never identifiers or implicit authority. Every add,
// change or revocation only takes effect after an explicit approval request is
// approved by the re-authorized owner.

import { SECRET_VALUE_PATTERN, isObject, isSafeText, issue, type ContractIssue } from "./common.ts";

export const HOST_TRUST_STATES = ["pending-approval", "approved", "reauthorization-required", "revoked"] as const;
export type HostTrustState = (typeof HOST_TRUST_STATES)[number];

export const HOST_CREDENTIAL_REF_SCHEMES = ["vault", "security-agent"] as const;
export type HostCredentialRefScheme = (typeof HOST_CREDENTIAL_REF_SCHEMES)[number];
export interface HostCredentialRef {
  scheme: HostCredentialRefScheme;
  /** An opaque reference to the per-host credential; never the credential value. */
  reference: string;
}

export const HOST_ID_PATTERN = /^host-[0-9a-f]{32}$/;
export const HOST_APPROVAL_ID_PATTERN = /^approval-[0-9a-f]{32}$/;
export const HOST_ENDPOINT_ID_PATTERN = /^endpoint-[0-9a-f]{16}$/;
export const HOST_MAX_ENDPOINTS = 16;
export const HOST_APPROVAL_TTL_MS = 5 * 60 * 1000;
export const HOST_DISPLAY_NAME_MAX = 120;
export const HOST_REASON_MAX = 200;
export const HOST_OWNER_MAX = 128;

export interface HostEndpoint {
  id: string;
  /** Normalized origin (scheme + host + optional port); no path, query or credentials. */
  origin: string;
  approvedBy: string;
  approvedAt: string;
}

export interface HostApproval {
  approvedBy: string;
  approvedAt: string;
  reason: string;
}

export interface HostRevocation {
  revokedBy: string;
  revokedAt: string;
  reason: string;
}

export interface HostPendingChange {
  approvalId: string;
  kind: "register" | "change" | "revoke";
  requestedBy: string;
  requestedAt: string;
  expiresAt: string;
  reason: string;
  displayName?: string;
  endpoints?: string[];
  credentialRef?: HostCredentialRef;
}

export interface HomeHostRecord {
  hostId: string;
  owner: string;
  displayName: string;
  /** Approved endpoints only; pending endpoints live in pendingChange. */
  endpoints: HostEndpoint[];
  credentialRef: HostCredentialRef;
  trustState: HostTrustState;
  pendingChange: HostPendingChange | null;
  approval: HostApproval | null;
  revocation: HostRevocation | null;
  createdAt: string;
  updatedAt: string;
}

export interface HomeHostRegistryFile {
  schemaVersion: 1;
  hosts: HomeHostRecord[];
}

function isLoopbackEndpointHost(hostname: string): boolean {
  const bare = hostname.startsWith("[") && hostname.endsWith("]") ? hostname.slice(1, -1) : hostname;
  if (bare === "localhost" || bare === "::1") return true;
  if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(bare)) {
    const parts = bare.split(".").map(Number);
    return parts.length === 4 && parts.every((part) => part >= 0 && part <= 255) && parts[0] === 127;
  }
  return false;
}

/**
 * Normalizes an approved host endpoint to its exact origin. HTTPS is required
 * outside loopback; credentials, paths, queries and fragments are refused.
 */
export function normalizeHostEndpoint(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (trimmed.length === 0 || trimmed.length > 256 || /[\s\u0000-\u001f\u007f]/.test(trimmed)) return null;
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return null;
  }
  if (!url.hostname || url.username || url.password || url.search || url.hash) return null;
  if (url.pathname !== "/" || url.port === "0") return null;
  const loopback = isLoopbackEndpointHost(url.hostname);
  if (url.protocol !== "https:" && !(url.protocol === "http:" && loopback)) return null;
  return url.origin;
}

const CREDENTIAL_REF_PATTERN = /^(vault|security-agent):[A-Za-z0-9._:/-]{1,120}$/;

export function isHostCredentialRef(value: unknown): value is HostCredentialRef {
  if (!isObject(value)) return false;
  if (Object.keys(value).some((key) => key !== "scheme" && key !== "reference")) return false;
  if (!HOST_CREDENTIAL_REF_SCHEMES.includes(value.scheme as HostCredentialRefScheme)) return false;
  if (typeof value.reference !== "string" || !CREDENTIAL_REF_PATTERN.test(value.reference)) return false;
  if (!value.reference.startsWith(`${value.scheme}:`)) return false;
  return !SECRET_VALUE_PATTERN.test(value.reference);
}

function isIsoTime(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= 40 && !Number.isNaN(Date.parse(value));
}

function isTrimmedSafeText(value: unknown, max: number): value is string {
  return isSafeText(value, max) && value.trim() === value;
}

function checkKeys(value: Record<string, unknown>, allowed: readonly string[], path: string, issues: ContractIssue[]): void {
  for (const key of Object.keys(value)) {
    if (!allowed.includes(key)) {
      issues.push(issue(path ? `${path}.${key}` : key, "unknown_field", "field is not part of the host contract"));
    }
  }
}

function validateEndpointOrigins(value: unknown, path: string, issues: ContractIssue[]): string[] | null {
  if (!Array.isArray(value) || value.length === 0 || value.length > HOST_MAX_ENDPOINTS) {
    issues.push(issue(path, "invalid_endpoints", `must be an array of 1-${HOST_MAX_ENDPOINTS} approved endpoint origins`));
    return null;
  }
  const origins: string[] = [];
  value.forEach((entry, index) => {
    const origin = normalizeHostEndpoint(entry);
    if (!origin) {
      issues.push(issue(`${path}[${index}]`, "invalid_endpoint", "endpoints must be https origins or http loopback origins without credentials, path, query or fragment"));
      return;
    }
    if (origins.includes(origin)) issues.push(issue(`${path}[${index}]`, "duplicate_endpoint", "endpoint origins must be unique"));
    else origins.push(origin);
  });
  return origins;
}

export interface HostRegistrationInput {
  displayName: string;
  endpoints: string[];
  credentialRef: HostCredentialRef;
  reason: string;
}

export interface HostChangeInput {
  displayName?: string;
  endpoints?: string[];
  credentialRef?: HostCredentialRef;
  reason: string;
}

export interface HostRevokeRequestInput {
  reason: string;
}

export interface HostApprovalInput {
  approvalId: string;
  confirm: true;
}

export type HostValidationResult<T> = { ok: true; value: T } | { ok: false; issues: ContractIssue[] };

function acceptedKeys(value: Record<string, unknown>, allowed: readonly string[], issues: ContractIssue[]): void {
  for (const key of Object.keys(value)) {
    if (!allowed.includes(key)) issues.push(issue(key, "unknown_field", "field is not part of this host request"));
  }
}

function trimmedText(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return isSafeText(trimmed, max) ? trimmed : null;
}

export function validateHostRegistrationInput(input: unknown): HostValidationResult<HostRegistrationInput> {
  const issues: ContractIssue[] = [];
  if (!isObject(input)) return { ok: false, issues: [issue("$", "invalid_type", "registration must be an object")] };
  acceptedKeys(input, ["displayName", "endpoints", "credentialRef", "reason"], issues);
  const displayName = trimmedText(input.displayName, HOST_DISPLAY_NAME_MAX);
  if (!displayName) issues.push(issue("displayName", "invalid_display_name", `displayName must be safe text up to ${HOST_DISPLAY_NAME_MAX} characters`));
  const endpoints = validateEndpointOrigins(input.endpoints, "endpoints", issues);
  const credentialRef = isHostCredentialRef(input.credentialRef) ? input.credentialRef : null;
  if (!credentialRef) issues.push(issue("credentialRef", "invalid_credential_ref", "credentialRef must be a vault or security-agent reference whose scheme matches"));
  const reason = trimmedText(input.reason, HOST_REASON_MAX);
  if (!reason) issues.push(issue("reason", "invalid_reason", `reason must be safe text up to ${HOST_REASON_MAX} characters`));
  if (issues.length > 0 || !displayName || !endpoints || !reason || !credentialRef) return { ok: false, issues };
  return { ok: true, value: { displayName, endpoints, credentialRef, reason } };
}

export function validateHostChangeInput(input: unknown): HostValidationResult<HostChangeInput> {
  const issues: ContractIssue[] = [];
  if (!isObject(input)) return { ok: false, issues: [issue("$", "invalid_type", "change must be an object")] };
  acceptedKeys(input, ["displayName", "endpoints", "credentialRef", "reason"], issues);
  const reason = trimmedText(input.reason, HOST_REASON_MAX);
  if (!reason) issues.push(issue("reason", "invalid_reason", `reason must be safe text up to ${HOST_REASON_MAX} characters`));
  const value: HostChangeInput = { reason: reason ?? "" };
  const hasField = input.displayName !== undefined || input.endpoints !== undefined || input.credentialRef !== undefined;
  if (!hasField) issues.push(issue("change", "empty_change", "at least one of displayName, endpoints or credentialRef is required"));
  if (input.displayName !== undefined) {
    const displayName = trimmedText(input.displayName, HOST_DISPLAY_NAME_MAX);
    if (!displayName) issues.push(issue("displayName", "invalid_display_name", "displayName must be safe non-empty text"));
    else value.displayName = displayName;
  }
  if (input.endpoints !== undefined) {
    const endpoints = validateEndpointOrigins(input.endpoints, "endpoints", issues);
    if (endpoints) value.endpoints = endpoints;
  }
  if (input.credentialRef !== undefined) {
    const credentialRef = isHostCredentialRef(input.credentialRef) ? input.credentialRef : null;
    if (!credentialRef) issues.push(issue("credentialRef", "invalid_credential_ref", "credentialRef must be a vault or security-agent reference whose scheme matches"));
    else value.credentialRef = credentialRef;
  }
  if (issues.length > 0 || !reason) return { ok: false, issues };
  return { ok: true, value };
}

export function validateHostApprovalInput(input: unknown): HostValidationResult<HostApprovalInput> {
  const issues: ContractIssue[] = [];
  if (!isObject(input)) return { ok: false, issues: [issue("$", "invalid_type", "approval must be an object")] };
  acceptedKeys(input, ["approvalId", "confirm"], issues);
  const approvalId = typeof input.approvalId === "string" && HOST_APPROVAL_ID_PATTERN.test(input.approvalId) ? input.approvalId : null;
  if (!approvalId) issues.push(issue("approvalId", "invalid_approval_id", "approvalId must be a pending approval identifier"));
  if (input.confirm !== true) issues.push(issue("confirm", "approval_not_confirmed", "confirm: true is required for explicit approval"));
  if (issues.length > 0 || !approvalId) return { ok: false, issues };
  return { ok: true, value: { approvalId, confirm: true } };
}

export function validateHostRevokeRequestInput(input: unknown): HostValidationResult<HostRevokeRequestInput> {
  const issues: ContractIssue[] = [];
  if (!isObject(input)) return { ok: false, issues: [issue("$", "invalid_type", "revocation request must be an object")] };
  acceptedKeys(input, ["reason"], issues);
  const reason = trimmedText(input.reason, HOST_REASON_MAX);
  if (!reason) issues.push(issue("reason", "invalid_reason", `reason must be safe text up to ${HOST_REASON_MAX} characters`));
  if (issues.length > 0 || !reason) return { ok: false, issues };
  return { ok: true, value: { reason } };
}

function validateEndpointRecords(value: unknown, path: string, issues: ContractIssue[]): void {
  if (!Array.isArray(value) || value.length > HOST_MAX_ENDPOINTS) {
    issues.push(issue(path, "invalid_endpoints", `endpoints must be an array of at most ${HOST_MAX_ENDPOINTS} records`));
    return;
  }
  const ids = new Set<string>();
  const origins = new Set<string>();
  value.forEach((entry, index) => {
    const at = `${path}[${index}]`;
    if (!isObject(entry)) {
      issues.push(issue(at, "invalid_type", "endpoint must be an object"));
      return;
    }
    checkKeys(entry, ["id", "origin", "approvedBy", "approvedAt"], at, issues);
    if (typeof entry.id !== "string" || !HOST_ENDPOINT_ID_PATTERN.test(entry.id)) issues.push(issue(`${at}.id`, "invalid_endpoint_id", "endpoint ids must be server-generated"));
    else if (ids.has(entry.id)) issues.push(issue(`${at}.id`, "duplicate_endpoint_id", "endpoint ids must be unique"));
    else ids.add(entry.id);
    const origin = normalizeHostEndpoint(entry.origin);
    if (!origin || origin !== entry.origin) issues.push(issue(`${at}.origin`, "invalid_endpoint", "origin must be a normalized approved endpoint"));
    else if (origins.has(origin)) issues.push(issue(`${at}.origin`, "duplicate_endpoint", "endpoint origins must be unique"));
    else origins.add(origin);
    if (!isSafeText(entry.approvedBy, HOST_OWNER_MAX)) issues.push(issue(`${at}.approvedBy`, "invalid_owner", "approvedBy must be a safe principal"));
    if (!isIsoTime(entry.approvedAt)) issues.push(issue(`${at}.approvedAt`, "invalid_time", "approvedAt must be an ISO timestamp"));
  });
}

function validatePendingChange(value: unknown, path: string, issues: ContractIssue[]): void {
  if (value === null) return;
  if (!isObject(value)) {
    issues.push(issue(path, "invalid_type", "pendingChange must be an object or null"));
    return;
  }
  checkKeys(value, ["approvalId", "kind", "requestedBy", "requestedAt", "expiresAt", "reason", "displayName", "endpoints", "credentialRef"], path, issues);
  if (typeof value.approvalId !== "string" || !HOST_APPROVAL_ID_PATTERN.test(value.approvalId)) issues.push(issue(`${path}.approvalId`, "invalid_approval_id", "approvalId must be a pending approval identifier"));
  if (!["register", "change", "revoke"].includes(value.kind as string)) issues.push(issue(`${path}.kind`, "invalid_kind", "kind must be register, change or revoke"));
  if (!isSafeText(value.requestedBy, HOST_OWNER_MAX)) issues.push(issue(`${path}.requestedBy`, "invalid_owner", "requestedBy must be a safe principal"));
  if (!isIsoTime(value.requestedAt)) issues.push(issue(`${path}.requestedAt`, "invalid_time", "requestedAt must be an ISO timestamp"));
  if (!isIsoTime(value.expiresAt)) issues.push(issue(`${path}.expiresAt`, "invalid_time", "expiresAt must be an ISO timestamp"));
  if (!isTrimmedSafeText(value.reason, HOST_REASON_MAX)) issues.push(issue(`${path}.reason`, "invalid_reason", "reason must be safe text"));
  if (value.displayName !== undefined && !isTrimmedSafeText(value.displayName, HOST_DISPLAY_NAME_MAX)) issues.push(issue(`${path}.displayName`, "invalid_display_name", "displayName must be safe text"));
  if (value.endpoints !== undefined) validateEndpointOrigins(value.endpoints, `${path}.endpoints`, issues);
  if (value.credentialRef !== undefined && !isHostCredentialRef(value.credentialRef)) issues.push(issue(`${path}.credentialRef`, "invalid_credential_ref", "credentialRef must be a host credential reference"));
  if (value.kind === "register" && (value.displayName === undefined || value.endpoints === undefined || value.credentialRef === undefined)) {
    issues.push(issue(path, "invalid_pending_change", "a registration approval needs displayName, endpoints and credentialRef"));
  }
  if (value.kind === "revoke" && (value.displayName !== undefined || value.endpoints !== undefined || value.credentialRef !== undefined)) {
    issues.push(issue(path, "invalid_pending_change", "a revocation approval only carries its reason"));
  }
  if (value.kind === "change" && value.displayName === undefined && value.endpoints === undefined && value.credentialRef === undefined) {
    issues.push(issue(path, "invalid_pending_change", "a change approval needs at least one changed field"));
  }
}

function validateApproval(value: unknown, path: string, issues: ContractIssue[]): void {
  if (value === null) return;
  if (!isObject(value)) {
    issues.push(issue(path, "invalid_type", "approval must be an object or null"));
    return;
  }
  checkKeys(value, ["approvedBy", "approvedAt", "reason"], path, issues);
  if (!isSafeText(value.approvedBy, HOST_OWNER_MAX)) issues.push(issue(`${path}.approvedBy`, "invalid_owner", "approvedBy must be a safe principal"));
  if (!isIsoTime(value.approvedAt)) issues.push(issue(`${path}.approvedAt`, "invalid_time", "approvedAt must be an ISO timestamp"));
  if (!isTrimmedSafeText(value.reason, HOST_REASON_MAX)) issues.push(issue(`${path}.reason`, "invalid_reason", "reason must be safe text"));
}

function validateRevocation(value: unknown, path: string, issues: ContractIssue[]): void {
  if (value === null) return;
  if (!isObject(value)) {
    issues.push(issue(path, "invalid_type", "revocation must be an object or null"));
    return;
  }
  checkKeys(value, ["revokedBy", "revokedAt", "reason"], path, issues);
  if (!isSafeText(value.revokedBy, HOST_OWNER_MAX)) issues.push(issue(`${path}.revokedBy`, "invalid_owner", "revokedBy must be a safe principal"));
  if (!isIsoTime(value.revokedAt)) issues.push(issue(`${path}.revokedAt`, "invalid_time", "revokedAt must be an ISO timestamp"));
  if (!isTrimmedSafeText(value.reason, HOST_REASON_MAX)) issues.push(issue(`${path}.reason`, "invalid_reason", "reason must be safe text"));
}

export function validateHomeHostRecord(value: unknown): ContractIssue[] {
  const issues: ContractIssue[] = [];
  if (!isObject(value)) return [issue("host", "invalid_type", "host record must be an object")];
  checkKeys(value, ["hostId", "owner", "displayName", "endpoints", "credentialRef", "trustState", "pendingChange", "approval", "revocation", "createdAt", "updatedAt"], "", issues);
  if (typeof value.hostId !== "string" || !HOST_ID_PATTERN.test(value.hostId)) issues.push(issue("hostId", "invalid_host_id", "hostId must be a stable server-generated identifier"));
  if (!isSafeText(value.owner, HOST_OWNER_MAX)) issues.push(issue("owner", "invalid_owner", "owner must be a safe owner principal"));
  if (!isTrimmedSafeText(value.displayName, HOST_DISPLAY_NAME_MAX)) issues.push(issue("displayName", "invalid_display_name", "displayName must be safe text"));
  if (!isHostCredentialRef(value.credentialRef)) issues.push(issue("credentialRef", "invalid_credential_ref", "credentialRef must be a per-host reference"));
  validateEndpointRecords(value.endpoints, "endpoints", issues);
  const state = HOST_TRUST_STATES.includes(value.trustState as HostTrustState) ? (value.trustState as HostTrustState) : null;
  if (!state) issues.push(issue("trustState", "invalid_trust_state", `trustState must be one of: ${HOST_TRUST_STATES.join(", ")}`));
  validatePendingChange(value.pendingChange, "pendingChange", issues);
  validateApproval(value.approval, "approval", issues);
  validateRevocation(value.revocation, "revocation", issues);
  if (!isIsoTime(value.createdAt)) issues.push(issue("createdAt", "invalid_time", "createdAt must be an ISO timestamp"));
  if (!isIsoTime(value.updatedAt)) issues.push(issue("updatedAt", "invalid_time", "updatedAt must be an ISO timestamp"));
  if (state === "pending-approval") {
    if (!isObject(value.pendingChange) || value.pendingChange.kind !== "register") issues.push(issue("pendingChange", "invalid_pending_change", "pending-approval requires a registration approval request"));
    if (Array.isArray(value.endpoints) && value.endpoints.length !== 0) issues.push(issue("endpoints", "invalid_endpoints", "pending registration has no approved endpoints yet"));
    if (value.approval !== null) issues.push(issue("approval", "unexpected_approval", "pending registration has not been approved yet"));
    if (value.revocation !== null) issues.push(issue("revocation", "unexpected_revocation", "pending registration is not revoked"));
  }
  if (state === "approved") {
    if (value.pendingChange !== null) issues.push(issue("pendingChange", "unexpected_pending_change", "an approved host has no pending change"));
    if (!Array.isArray(value.endpoints) || value.endpoints.length === 0) issues.push(issue("endpoints", "missing_approved_endpoints", "an approved host needs at least one approved endpoint"));
    if (value.approval === null) issues.push(issue("approval", "missing_approval", "an approved host needs an approval record"));
    if (value.revocation !== null) issues.push(issue("revocation", "unexpected_revocation", "an approved host is not revoked"));
  }
  if (state === "reauthorization-required") {
    if (!isObject(value.pendingChange) || !["change", "revoke"].includes(value.pendingChange.kind as string)) issues.push(issue("pendingChange", "invalid_pending_change", "reauthorization-required needs a change or revocation approval request"));
    if (value.approval === null) issues.push(issue("approval", "missing_approval", "reauthorization-required needs a prior approval"));
    if (value.revocation !== null) issues.push(issue("revocation", "unexpected_revocation", "pending revocation is not revoked yet"));
  }
  if (state === "revoked") {
    if (value.pendingChange !== null) issues.push(issue("pendingChange", "unexpected_pending_change", "a revoked host has no pending change"));
    if (value.approval === null) issues.push(issue("approval", "missing_approval", "a revoked host keeps its prior approval"));
    if (value.revocation === null) issues.push(issue("revocation", "missing_revocation", "a revoked host needs a revocation record"));
  }
  return issues;
}

export function validateHomeHostRegistryFile(value: unknown): ContractIssue[] {
  const issues: ContractIssue[] = [];
  if (!isObject(value)) return [issue("registry", "invalid_type", "host registry must be an object")];
  checkKeys(value, ["schemaVersion", "hosts"], "", issues);
  if (value.schemaVersion !== 1) issues.push(issue("schemaVersion", "invalid_version", "host registry schemaVersion must be 1"));
  if (!Array.isArray(value.hosts) || value.hosts.length > 1000) {
    issues.push(issue("hosts", "invalid_hosts", "hosts must be an array of at most 1000 records"));
    return issues;
  }
  const ids = new Set<string>();
  const refOwners = new Map<string, string>();
  value.hosts.forEach((entry, index) => {
    const path = `hosts[${index}]`;
    for (const item of validateHomeHostRecord(entry)) issues.push(issue(`${path}.${item.path}`, item.code, item.message));
    if (!isObject(entry)) return;
    if (typeof entry.hostId === "string") {
      if (ids.has(entry.hostId)) issues.push(issue(`${path}.hostId`, "duplicate_host_id", "hostIds must be unique"));
      ids.add(entry.hostId);
    }
    const refs: [unknown, string][] = [[entry.credentialRef, `${path}.credentialRef`]];
    if (isObject(entry.pendingChange) && entry.pendingChange.credentialRef !== undefined) refs.push([entry.pendingChange.credentialRef, `${path}.pendingChange.credentialRef`]);
    for (const [ref, at] of refs) {
      if (!isHostCredentialRef(ref) || typeof entry.hostId !== "string") continue;
      const key = `${ref.scheme}:${ref.reference}`;
      const previous = refOwners.get(key);
      if (previous !== undefined && previous !== entry.hostId) issues.push(issue(at, "duplicate_credential_ref", "credential references must not be shared by different hosts"));
      else refOwners.set(key, entry.hostId);
    }
  });
  return issues;
}

export interface HostTrustPresentation {
  hostId: string;
  owner: string;
  origin: string;
  credentialRef: HostCredentialRef;
}

export const HOST_TRUST_REASONS = ["trusted", "unknown-host", "owner-mismatch", "unapproved", "reauthorization-required", "revoked", "endpoint-mismatch", "credential-mismatch", "invalid-request"] as const;
export type HostTrustReason = (typeof HOST_TRUST_REASONS)[number];
export interface HostTrustDecision {
  trusted: boolean;
  reason: HostTrustReason;
}

export function isHostTrustPresentation(value: unknown): value is HostTrustPresentation {
  if (!isObject(value)) return false;
  if (typeof value.hostId !== "string" || !HOST_ID_PATTERN.test(value.hostId)) return false;
  if (!isSafeText(value.owner, HOST_OWNER_MAX)) return false;
  if (normalizeHostEndpoint(value.origin) === null) return false;
  return isHostCredentialRef(value.credentialRef);
}

/**
 * Evaluates trust for a presented host request. Every mismatch fails closed;
 * names and endpoint addresses are never used to look up or grant trust.
 */
export function evaluateHostTrust(record: HomeHostRecord | null | undefined, presented: unknown): HostTrustDecision {
  if (!isHostTrustPresentation(presented)) return { trusted: false, reason: "invalid-request" };
  if (!record || record.hostId !== presented.hostId) return { trusted: false, reason: "unknown-host" };
  if (record.owner !== presented.owner) return { trusted: false, reason: "owner-mismatch" };
  if (record.trustState === "revoked") return { trusted: false, reason: "revoked" };
  if (record.trustState === "pending-approval") return { trusted: false, reason: "unapproved" };
  if (record.trustState === "reauthorization-required") return { trusted: false, reason: "reauthorization-required" };
  if (record.trustState !== "approved") return { trusted: false, reason: "unapproved" };
  if (record.credentialRef.scheme !== presented.credentialRef.scheme || record.credentialRef.reference !== presented.credentialRef.reference) {
    return { trusted: false, reason: "credential-mismatch" };
  }
  const origin = normalizeHostEndpoint(presented.origin);
  if (!origin || !record.endpoints.some((endpoint) => endpoint.origin === origin)) return { trusted: false, reason: "endpoint-mismatch" };
  return { trusted: true, reason: "trusted" };
}
