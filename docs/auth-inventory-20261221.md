# Auth inventory + DevMoter-Auth adapter — Devmoter-HOME (2026-12-21, Track B)

- Base: `main` @ `b6f3b9e4738b92599a13c8e522d9b4523025b0f2` (fixed SHA recorded before changes; verify against
  GitHub before merging — main may have moved).
- Auth contract source: `devmoter-project/DevMoter-Auth` main
  `a182adefd400afda68d72bc779d85e847147bc11` — minimal Python slice,
  **NO-RELEASE**: issuer `http://127.0.0.1:8787`, evidence schema `1.0`,
  OAuth code+PKCE S256 / device flow contracts, TOTP, sessions, pairing.
  **Not implemented in Auth yet:** JWS/JWKS signing, HTTP transport,
  real WebAuthn verification, live family integration (Auth issues #10–#17).
- Proposed audience for this product: `devmoter:home` (contract proposal;
  Auth does not yet publish an audience registry — unverified).

## Responsibilities (unchanged)

Auth = identity proof only, grants zero permissions. Security Agent = final
authorization (incl. MFA/step-up and operation approval). Vault = secrets.
HOME = sole remote entry point (Tailscale Serve maintained, Funnel prohibited).
HOME is the sole remote entry point (Tailscale Serve maintained, Funnel prohibited); HOME holds no passwords/secrets, and Security Agent remains final authorization.

## Current authentication inventory

| Area | Implementation | Dependencies | Callers |
| --- | --- | --- | --- |
| Account / user | apps/home/server/home-auth.ts (758 lines, delegates sign-in/session verify to Security Agent when DEVMOTER_HOME_AUTH=required), apps/home/src/features/auth/{LoginScreen,AuthCenter}.tsx | zero deps in root/home package.json | apps/home/server/api.ts createHomeAuth; apps/home/test/home-auth.test.ts |
| OAuth / OIDC | no HOME-side OIDC client; integration contract vocabulary in packages/contracts/src/integration/authz.ts, docs/authentication-integration-policy.md | - | packages/contracts tests |
| Login / password | apps/home/src/services/auth-api.ts (login/logout/devices), HOME stores no password (policy doc) | - | apps/home/src/hooks/useAuth.ts |
| MFA / TOTP | via Security Agent (AuthCenter/LoginScreen code entry, home-auth amr handling) | - | apps/home/test/home-auth.test.ts |
| Passkey / WebAuthn | apps/home/src/services/passkey.ts (82 lines, RP-id/origin checks, create/get credential) | WebAuthn browser API | AuthCenter/LoginScreen |
| Device auth / pairing | home-auth trusted-device cookies (SESSION/DEVICE/TRUSTED cookie names), host trust in apps/home/server/host-registry.ts | - | apps/home/test/{home-auth,host-registry}.test.ts |
| Session | apps/home/server/{home-auth,session-policy,workspace-session,fast-sso,fast-ui-gateway}.ts, service-token.ts (service:home loopback bearer) | - | agent-workspace/fast-chat-read/fast-settings-policy callers |
| AuthZ (keep) | apps/home/server/{fast-approval-policy,fast-backend-policy,fast-settings-policy}.ts, packages/contracts authz, PermissionCenter | - | module integration APIs |

Existing tests: apps/home/test/{home-auth,auth-preflight,auth-defaults,session-policy,fast-sso,start-authenticated}.test.ts (93 test files total).

## Adapter added in this PR (additive, not wired)

- `apps/home/server/devmoter-auth-adapter.ts` — zero-dependency fail-closed client for Auth evidence:
  strict schema/issuer/audience/subject/session/amr/expiry validation
  mirroring Auth `models.validate_evidence`, PKCE S256 authorization-request
  builder, discovery check. Because Auth signing/JWKS is unimplemented,
  `authenticate()` **denies** unless a cryptographic verifier or Auth
  introspection function is injected; shape checks alone never authenticate.
  Disabled by default; disabled also denies (no unauthenticated fallback).
  Issuer policy: loopback HTTP by default; HTTPS `*.ts.net` only with explicit
  Tailscale-Serve attestation flag (Funnel prohibited; hostname alone cannot
  prove Serve vs Funnel).
- `apps/home/test/devmoter-auth-adapter.test.ts` — contract tests for the above.
- This document.

**Not done / unverified:** legacy authentication is intentionally untouched
(no deletion, no weakening, no bypass of Security Agent authorization/MFA,
product access control/API keys/ownership/approval all retained). The adapter
is not yet wired into request handling, and live Auth E2E is not verified.
Future: home-auth.ts gains Auth as identity source behind the same cookie/session policy, HOME staying the only remote entry (Serve only). Existing Security-Agent delegation remains until Auth is live-verified. Adapter additive, not wired yet.

## Migration gates before legacy removal

1. Auth implements JWS/JWKS (or a specified introspection endpoint) + transport.
2. Audience registry and subject mapping for `devmoter:home` are agreed.
3. Live E2E: login → evidence → this product → Security Agent authorization,
   including expiry/revocation/step-up failure cases (fail-closed).
4. Mari approves cutover per product; only then is legacy auth removed.
