// DevMoter-Auth adapter (Track B, 2026-12-21) — Devmoter-HOME
// Contract source: devmoter-project/DevMoter-Auth main a182adefd400afda68d72bc779d85e847147bc11
//   DEFAULT_ISSUER=http://127.0.0.1:8787, EVIDENCE_SCHEMA_VERSION="1.0",
//   AuthEvidence{issuer,audience,subject,issued_at,expires_at,session_id,amr,grants_permissions:false}
// Auth is authentication only and grants zero permissions. HOME is the sole remote entry point (Tailscale Serve maintained, Funnel prohibited); HOME holds no passwords/secrets, and Security Agent remains final authorization.
// Auth signing/JWKS and HTTP transport are NOT implemented yet (Auth README
// NO-RELEASE / issues #10-#17), so this client FAILS CLOSED: shape checks
// alone never authenticate anyone. A caller must inject a cryptographic
// verifier or an Auth introspection function; without one, authenticate()
// throws. Legacy product authentication is untouched by this module and must
// not be removed or weakened until Auth is complete and live-verified.
// No unauthenticated fallback. No secrets are logged or embedded in errors.

export const DEVMOTER_AUTH_DEFAULT_ISSUER = "http://127.0.0.1:8787";
export const DEVMOTER_AUTH_SCHEMA_VERSION = "1.0";
export const DEVMOTER_AUTH_AUDIENCE = "devmoter:home";
export const DEVMOTER_AUTH_MAX_TTL_SECONDS = 3600;


export interface AuthEvidenceInput {
  schema_version: string; issuer: string; audience: string; subject: string;
  issued_at: number; expires_at: number; session_id: string; amr: string[];
  grants_permissions?: boolean; metadata?: Record<string, unknown>;
}
export interface AuthPrincipal {
  subject: string; sessionId: string; audience: string; issuer: string;
  issuedAt: number; expiresAt: number; amr: readonly string[]; grantsPermissions: false;
}
export interface ValidateOptions {
  issuer?: string; audience?: string; expectedSubject?: string | null;
  requiredAmr?: string[]; maxAgeSeconds?: number | null; nowSeconds?: number;
  allowTailscaleServeIssuer?: boolean;
}
export type EvidenceVerifier = (evidence: AuthEvidenceInput) => boolean | Promise<boolean>;
export interface VerifyOptions extends ValidateOptions {
  verifySignature?: EvidenceVerifier | null; introspect?: EvidenceVerifier | null;
}
export interface AdapterConfig {
  enabled?: boolean; issuer?: string; audience?: string;
  allowTailscaleServeIssuer?: boolean;
  verifySignature?: EvidenceVerifier | null; introspect?: EvidenceVerifier | null;
  fetchImpl?: typeof fetch; timeoutMs?: number;
}

export class DevMoterAuthAdapterError extends Error {
  code: string;
  constructor(code: string) {
    super(code);
    this.name = "DevMoterAuthAdapterError";
    this.code = code;
  }
}
function fail(code: string): never { throw new DevMoterAuthAdapterError(code); }
const isLoopback = (h: string): boolean => h === "127.0.0.1" || h === "::1" || h === "[::1]" || h === "localhost";

/** Issuer must be loopback HTTP, or (explicit opt-in) HTTPS on a *.ts.net
 *  Tailscale Serve name. Funnel is prohibited; a hostname alone cannot prove
 *  Serve-vs-Funnel, so the opt-in flag is the operator's attestation that the
 *  name is Serve-only and HOME remains the sole remote entry point. */
export function validateIssuerUrl(raw: string, { allowTailscaleServeIssuer = false }: { allowTailscaleServeIssuer?: boolean } = {}): string {
  let url: URL;
  try { url = new URL(String(raw)); } catch { fail("auth_issuer_invalid"); }
  if (url.username || url.password || url.search || url.hash) fail("auth_issuer_invalid");
  if (url.protocol === "http:" && isLoopback(url.hostname)) return url.origin;
  if (allowTailscaleServeIssuer && url.protocol === "https:" && url.hostname.endsWith(".ts.net")) return url.origin;
  fail("auth_issuer_not_allowed");
}

/** Strict shape/claim validation mirroring Auth models.validate_evidence.
 *  This does NOT prove authenticity; see verifyEvidence(). */
export function validateEvidenceShape(evidence: AuthEvidenceInput, {
  issuer = DEVMOTER_AUTH_DEFAULT_ISSUER,
  audience = DEVMOTER_AUTH_AUDIENCE,
  expectedSubject = null,
  requiredAmr = [],
  maxAgeSeconds = null,
  nowSeconds = Math.floor(Date.now() / 1000),
  allowTailscaleServeIssuer = false,
}: ValidateOptions = {}): AuthPrincipal {
  const expectedIssuer = validateIssuerUrl(issuer, { allowTailscaleServeIssuer });
  if (!evidence || typeof evidence !== "object" || Array.isArray(evidence)) fail("auth_evidence_malformed");
  const ev = evidence;
  if (ev.schema_version !== DEVMOTER_AUTH_SCHEMA_VERSION) fail("auth_evidence_schema_unsupported");
  if (ev.issuer !== expectedIssuer) fail("auth_evidence_issuer_mismatch");
  if (!audience || ev.audience !== audience) fail("auth_evidence_audience_mismatch");
  if (typeof ev.subject !== "string" || !ev.subject) fail("auth_evidence_subject_missing");
  if (expectedSubject !== null && ev.subject !== expectedSubject) fail("auth_evidence_subject_mismatch");
  if (typeof ev.session_id !== "string" || !ev.session_id) fail("auth_evidence_session_missing");
  if (ev.grants_permissions === true) fail("auth_evidence_must_not_grant_permissions");
  if (!Number.isInteger(ev.issued_at) || !Number.isInteger(ev.expires_at)) fail("auth_evidence_malformed");
  if (ev.expires_at <= ev.issued_at) fail("auth_evidence_window_invalid");
  if (ev.expires_at - ev.issued_at > DEVMOTER_AUTH_MAX_TTL_SECONDS) fail("auth_evidence_ttl_too_long");
  if (ev.issued_at > nowSeconds + 60) fail("auth_evidence_issued_in_future");
  if (nowSeconds >= ev.expires_at) fail("auth_evidence_expired");
  if (maxAgeSeconds !== null && nowSeconds - ev.issued_at > maxAgeSeconds) fail("auth_evidence_stale");
  if (!Array.isArray(ev.amr) || ev.amr.length === 0 || ev.amr.some((a) => typeof a !== "string" || !a)) fail("auth_evidence_amr_invalid");
  for (const need of requiredAmr) if (!ev.amr.includes(need)) fail("auth_evidence_amr_insufficient");
  if (ev.metadata !== undefined && (typeof ev.metadata !== "object" || ev.metadata === null || Array.isArray(ev.metadata))) fail("auth_evidence_malformed");
  const principal: AuthPrincipal = Object.freeze({
    subject: ev.subject, sessionId: ev.session_id, audience: ev.audience,
    issuer: ev.issuer, issuedAt: ev.issued_at, expiresAt: ev.expires_at,
    amr: Object.freeze([...ev.amr]), grantsPermissions: false,
  });
  return principal;
}

/** Authenticate evidence. Requires an injected verifier:
 *  - verifySignature(evidence) -> true  (JWS/JWKS, once Auth implements it), or
 *  - introspect(evidence) -> true       (server-to-server Auth check)
 *  With neither, throws auth_verification_unavailable (fail-closed), because
 *  unsigned evidence is spoofable. Verifier errors/false also deny. */
export async function verifyEvidence(evidence: AuthEvidenceInput, options: VerifyOptions = {}): Promise<AuthPrincipal> {
  const principal = validateEvidenceShape(evidence, options);
  const { verifySignature = null, introspect = null } = options;
  if (typeof verifySignature !== "function" && typeof introspect !== "function") {
    fail("auth_verification_unavailable");
  }
  let ok = false;
  try {
    if (typeof verifySignature === "function") ok = (await verifySignature(evidence)) === true;
    if (!ok && typeof introspect === "function") ok = (await introspect(evidence)) === true;
  } catch { fail("auth_verification_failed"); }
  if (!ok) fail("auth_verification_failed");
  return principal;
}

/** OAuth Authorization Code + PKCE S256 request URL (Auth oauth.py contract).
 *  Implicit/password grants and plain PKCE are never produced. */
export function buildAuthorizationRequest({ issuer = DEVMOTER_AUTH_DEFAULT_ISSUER, clientId, redirectUri, state, nonce, codeChallenge, allowTailscaleServeIssuer = false }: { issuer?: string; clientId: string; redirectUri: string; state: string; nonce: string; codeChallenge: string; allowTailscaleServeIssuer?: boolean }): string {
  const base = validateIssuerUrl(issuer, { allowTailscaleServeIssuer });
  if (!clientId || !redirectUri || !state || !nonce || !codeChallenge) fail("auth_oauth_request_incomplete");
  let redirect: URL;
  try { redirect = new URL(String(redirectUri)); } catch { fail("auth_oauth_redirect_invalid"); }
  if (!(redirect.protocol === "https:" || (redirect.protocol === "http:" && isLoopback(redirect.hostname)))) fail("auth_oauth_redirect_invalid");
  const q = new URLSearchParams({
    response_type: "code", client_id: String(clientId), redirect_uri: redirect.toString(),
    state: String(state), nonce: String(nonce),
    code_challenge: String(codeChallenge), code_challenge_method: "S256",
  });
  return `${base}/oauth/authorize?${q.toString()}`;
}

export function createDevMoterAuthAdapter(config: AdapterConfig = {}) {
  const {
    enabled = false,
    issuer = DEVMOTER_AUTH_DEFAULT_ISSUER,
    audience = DEVMOTER_AUTH_AUDIENCE,
    allowTailscaleServeIssuer = false,
    verifySignature = null,
    introspect = null,
    fetchImpl = globalThis.fetch,
    timeoutMs = 3000,
  } = config;
  const expectedIssuer = validateIssuerUrl(issuer, { allowTailscaleServeIssuer });
  return Object.freeze({
    enabled: enabled === true,
    issuer: expectedIssuer,
    audience,
    /** Disabled adapter denies; it never falls back to unauthenticated access.
     *  Callers keep their legacy auth path until migration is approved. */
    async authenticate(evidence: AuthEvidenceInput, options: ValidateOptions = {}): Promise<AuthPrincipal> {
      if (enabled !== true) fail("auth_adapter_disabled");
      return verifyEvidence(evidence, {
        ...options, issuer: expectedIssuer, audience,
        allowTailscaleServeIssuer, verifySignature, introspect,
      });
    },
    /** Discovery is informational until Auth implements signing/JWKS.
     *  If discovery says signing is unimplemented, this throws. */
    async fetchDiscovery() {
      if (typeof fetchImpl !== "function") fail("auth_verification_unavailable");
      let res: Response;
      try {
        res = await fetchImpl(`${expectedIssuer}/.well-known/openid-configuration`, {
          method: "GET", redirect: "error",
          signal: typeof AbortSignal !== "undefined" && AbortSignal.timeout ? AbortSignal.timeout(timeoutMs) : undefined,
        });
      } catch { fail("auth_discovery_unreachable"); }
      if (!res || res.ok !== true) fail("auth_discovery_unreachable");
      let doc: { issuer?: string; signing_implemented?: boolean; jwks_implemented?: boolean };
      try { doc = await res.json(); } catch { fail("auth_discovery_malformed"); }
      if (!doc || doc.issuer !== expectedIssuer) fail("auth_discovery_issuer_mismatch");
      if (doc.signing_implemented !== true || doc.jwks_implemented !== true) fail("auth_verification_unavailable");
      return doc;
    },
  });
}
