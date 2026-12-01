# Credi Marketplace — Self-Healing & Production Safety

## Purpose

Establish a controlled improvement loop for Credi Marketplace: observe, detect, classify, propose, validate, approve, apply, verify, and record. This is a safety contract, not a claim that production is already launch-certified.

## Immutable production guardrails

The following operations are prohibited in unattended CI, bots, and agents:

- `supabase db push`
- `supabase migration repair`
- `supabase db reset`
- Production schema drops, truncations, bulk permission changes, or destructive data rewrites.

The preflight checks automation source for prohibited Supabase CLI commands. It is read-only and does not connect to or mutate either remote project.

## Self-healing levels

| Level | Scope | Automation policy |
|---|---|---|
| L0 — Observe | Health, logs, latency, error rates, queues | Automatic |
| L1 — Safe repair | Retry idempotent jobs, clear stale local caches, restart stateless workers | Automatic only with bounded retries and verification |
| L2 — Code repair | Lint autofix, formatting, dependency patch proposals | Isolated branch + CI + review |
| L3 — Data/security | RLS, grants, SECURITY DEFINER, financial ledger, migrations | Human approval and reviewed change plan |
| L4 — Critical incident | Suspected data corruption, payment mismatch, auth compromise | Stop affected workflow, preserve evidence, incident response |

No agent receives standing permission to mutate production schema, wallet balances, payment records, RLS policies, secrets, or account privileges.

## Required controls

### Database

- Declarative CHECK, NOT NULL, UNIQUE, foreign-key, and exclusion constraints where domain rules justify them.
- Transaction boundaries for multi-row financial and inventory operations.
- Idempotency keys for payment/webhook/job processing.
- Append-only financial ledger with reconciliation; no direct balance rewrite as a repair shortcut.
- Triggers only for deterministic invariants, not hidden business workflows.
- RLS policies tested for both authorized and unauthorized roles.
- SECURITY DEFINER functions must set a safe search_path, use schema-qualified objects, and have explicit EXECUTE grants.
- Backups and restore drills must be verified before any production schema change.

### APIs and runtime

- Validate request bodies, query parameters, and webhook payloads at the boundary.
- Authenticate first; authorize every resource operation; enforce tenant ownership.
- Verify webhook signatures and deduplicate event IDs.
- Apply timeouts, bounded retries with jitter, circuit breakers, and correlation IDs.
- Never log secrets, tokens, payment details, or unnecessary personal data.
- Health checks must distinguish liveness from readiness and dependency health.

### CI/CD and recovery

- Required checks: migration catalog, dependency lock, secret scan, SAST, lint, typecheck, unit, integration, E2E, build, Preview deployment and smoke tests.
- Promote only the exact commit that passed Preview and required checks.
- Roll back application deployments to the last known-good immutable deployment when health gates fail.
- Database rollback is a separately reviewed forward-fix or restore plan; never assume SQL migrations are safely reversible.
- Preserve logs, deployment IDs, commit SHAs, migration hashes, and incident timelines.

## Automation currently added by this branch

- `scripts/credi-self-healing-audit.mjs`: read-only Poka-Yoke preflight for package/lock consistency, migration filename uniqueness, and prohibited unattended Supabase CLI commands.
- `.github/workflows/self-healing.yml`: manual, six-hour scheduled, and change-triggered preflight with retained evidence.
- `src/app/api/health/live/route.ts`: dependency-free liveness probe that reports process availability without querying downstream services.
- `src/app/api/health/ready/route.ts`: explicit readiness probe that delegates to the dependency-aware health contract.
- `scripts/credi-production-health-monitor.mjs` and `.github/workflows/production-health-monitor.yml`: HTTPS readiness probe every 15 minutes, bounded retries, strict checks for HTTP 200, application status, database operation, and authentication configuration; sanitized evidence artifact.
- The production monitor is intentionally read-only. A failed probe fails the workflow and uses GitHub Actions notifications; it does not restart services, roll back deployments, or mutate data.
- The current `/api/health` contract only actively queries the products table and checks Supabase configuration for authentication. Storage, messaging, media, and provider states are configuration indicators, not end-to-end service probes. Those components must not be certified healthy from this endpoint alone.

## Mandatory release gates still requiring evidence

1. Export and verify roles, schema, and data backups for Production and Preview; perform a restore rehearsal in an isolated project.
2. Reconcile the complete migration catalogs and SQL contents; preserve all applied version identities.
3. Review every SECURITY DEFINER function, effective grants, RLS policy overlap, and tenant-isolation tests.
4. Prove wallet double-entry invariants, refund idempotency, payment reconciliation, and webhook replay handling.
5. Verify Stripe test-mode flows and only then separately authorize live-mode readiness.
6. Verify LiveKit room/token lifecycle, signed webhooks, Cloudflare Stream ingest/delivery/replay, and recovery.
7. Run end-to-end buyer, seller, affiliate, B2B, chat, LIVE, KYC, moderation, and support journeys.
8. Verify production domain, TLS, environment variables, rate limits, monitoring, alerts, backups, restore RTO/RPO, and incident ownership.

## Operational decision

A green static audit is not proof of runtime correctness. A successful build is not proof of business correctness. The platform is launch-ready only after the release gates above have verifiable evidence and the production owner approves the release.
