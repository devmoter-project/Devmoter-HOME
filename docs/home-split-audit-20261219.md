# HOME modules split audit (2026-12-19)

`modules/` held source copies of standalone products. Each module was checked
against its standalone repository and against HOME's own runtime references
(`apps/`, `packages/`, `runtime/`, `scripts/`, `systemd/`).

## Removed in this change (ledger-only references)

- `modules/office` — standalone `devmoter-office` exists. HOME never builds or
  starts it; it was a library copy shown as Unavailable. The provenance row in
  `modules/SOURCES.tsv` is kept as the ledger reference.
- `modules/math-engine` — standalone `rust-math-engine` exists. Same as above:
  no HOME runtime reference beyond the registry/audit metadata, now removed.

## Kept: runtime-integrated copies (decision needed before removal)

These are not inert copies. HOME's installer/launcher builds and runs them
from `modules/`, so deleting them without a fetch-from-standalone replacement
would remove HOME functionality:

- `modules/fast` — built by `scripts/setup-modules.sh`, run by
  `devmoter-home-fast.service`, UI served via `apps/home/server/fast-ui-static.ts`.
  Standalone: `DevMoter-FAST`.
- `modules/base` — built/run the same way (`devmoter-home-base.service`,
  `runtime/src/base-setup.ts`). Standalone: `DevMoter-Base`.
- `modules/devagent` — Hermes engine driven by `apps/agent`
  (`devmoter-home-hermes.service`). Standalone: `Devv-Agent`.
- `modules/security-agent` — built by `scripts/build-security-agent.sh` into
  the HOME bin dir. Standalone: `DevMoter-Security-Agent`.
- `modules/wrapper` — first-party in-tree source (see its `PROVENANCE.json`),
  not an upstream copy; run by `devmoter-home-wrapper.service` with the
  `apps/wrapper` UI. A standalone `DevMoter-Wrapper` repository also exists,
  so which side is canonical needs an owner decision.

Recommended next step for the kept five: replace the bundled copies with a
manifest-style fetch from the standalone repositories (pinned by the
`modules/SOURCES.tsv` commits) in `setup-modules.sh` /
`build-security-agent.sh`, then delete the copies.
