# Credi Marketplace — launch readiness evidence matrix

**Snapshot date:** 2026-11-28  
**Scope:** repository `jhonbaza403/Credi-Marketplace-Afiliados-`, Supabase Production and Preview, and the connected Vercel deployment.  
**Decision:** NOT CERTIFIED FOR GLOBAL LAUNCH.

This matrix separates live observations, code changes in the review branch, and tests that still require a real isolated or provider environment. A static code check or successful build is not treated as end-to-end certification.

## Infrastructure and database

| Area | Verified evidence | Status |
|---|---|---|
| Supabase project availability | Production and Preview reported `ACTIVE_HEALTHY` | Observed healthy |
| Public-table RLS | 165 of 165 public tables in each project have RLS enabled | Structural pass |
| Production schema inventory | 165 public tables, 313 policies, 79 public triggers, 100 public routines, 936 public constraints | Snapshot captured |
| Preview schema inventory | 165 public tables, 312 policies, 79 public triggers, 98 public routines, 932 public constraints | Snapshot captured |
| Migration source files | All 261 remotely registered version IDs now have exact local SQL source on the review branch; 13 files recovered from a sibling repository branch | Source coverage pass |
| Migration history | 219 shared, 12 Production-only, 30 Preview-only | **Blocked** |
| Backup SQL files and manifests | Not yet generated on the user's local machine | **Blocked** |
| Isolated restore | Not yet performed | **Blocked** |
| Storage object backup | Production has 36 objects in `marketplace-media`; Preview has none in that bucket. SQL dumps do not contain object bytes. | **Blocked** |
| KYC/KYB bucket config | Both projects have private 10 MiB buckets with expected MIME allowlist | Config pass; upload E2E pending |

## Security

| Area | Verified evidence | Status |
|---|---|---|
| Security Advisor | 6 SECURITY DEFINER RPC warnings in Production; 19 in Preview | **Needs review** |
| RLS policy overlap | 4 groups in each project | **Needs review** |
| Preview duplicate indexes | 2 pairs | **Needs review** |
| Unused-index notices | 391 Production / 389 Preview | Observe; no automatic deletion |
| Wallet transfer RPC | Production public wrapper is invoker; Preview public wrapper has a different legacy body | **Critical defect; candidate prepared, unapplied** |
| Wallet refund RPC | Public wrapper definitions match; private implementation remains restricted from direct authenticated/anon execution | Contract tests pending |
| KYC RPC | Public wrapper definitions match; private implementation has empty search_path and is not directly executable by authenticated/anon | Contract tests pending |
| Group RPCs | SECURITY DEFINER, empty search_path, authenticated-only public execution; creator/admin and invitation checks present | Database contract observed; app integration not found |
| Leaked-password protection | Disabled in Production advisor snapshot | **Needs plan/feature availability check** |

## Application and commerce modules

| Module | Current evidence | Launch status |
|---|---|---|
| Buyer/seller marketplace | Routes, APIs, CI and existing E2E workflow are present | Runtime commerce journeys not re-certified |
| Affiliates | Order attribution and commission code/migrations exist | Commission and payout reconciliation E2E pending |
| B2B | Access and supplier workflows exist | Buyer/supplier isolation and KYB E2E pending |
| Inventory | Atomic order/stock reservations are implemented in SQL functions | Concurrency and compensation E2E pending |
| Wallet | Canonical private function is journal-aware; public wrapper differs across projects | **Blocked on DB backup, candidate migration, and transaction tests** |
| Stripe checkout | Server derives payable amount from the order; Stripe session helper verifies amount/currency; webhook signature and duplicate-event handling exist | Test-mode end-to-end and account settings not verified |
| Subscription billing | Webhook claim/deduplication exists. Review branch adds CSRF/rate-limit and Stripe idempotency for checkout. | Provider tests pending |
| KYC | Private buckets and active `kyc-upload` Edge Functions exist in both projects with matching source hash. Review branch fixes missing `documentType` and aligns UI to 10 MiB. | Real signed-upload + KYC submission test pending |
| CrediChat direct messages | Direct conversation RPC, messages, realtime subscriptions and media flows are present | Two-user E2E pending |
| CrediChat groups | Secure invitation RPCs and table exist, but code search did not find app/API callers for create/invite/respond RPCs | **Feature integration gap** |
| Moderation | RLS and moderation migrations exist | Abuse/report/appeal E2E pending |
| LIVE | LiveKit and Cloudflare Stream architecture exists in project history | Ingest, delivery, signed webhook, replay and recovery evidence pending |
| Internationalization/compliance | Multiple country and currency fields exist | Legal, tax, sanctions, privacy, consumer and seller-country readiness not certified |

## Monitoring, rollback and operations

| Control | Current evidence | Status |
|---|---|---|
| Existing health endpoint | Checks Supabase query against `products` and configuration values | Basic health only |
| Liveness/readiness | Review branch adds dependency-free `/api/health/live` and dependency-aware `/api/health/ready` endpoints | Code prepared; runtime probe pending |
| Runtime service probes | Storage, chat, media, Stripe, email and background jobs are not all actively probed by current health route | **Incomplete** |
| Application rollback | Vercel immutable deployments support rollback; no recent controlled rollback drill recorded | Pending drill |
| Database recovery | No isolated restore or RTO/RPO measurement | **Blocked** |
| Alert routing and ownership | GitHub Actions failure notifications available; production on-call and escalation ownership not evidenced | Pending |
| Self-healing agents | Static checks and bounded read-only monitoring only | Safe baseline; no autonomous DB changes |

## Review-branch corrections prepared

The current review branch includes:

- Recovery of the 13 SQL migration files missing from the main branch but present in the remote migration registries.
- A forward-only wallet transfer wrapper migration candidate with preconditions and postconditions. It has not been applied.
- Wallet API requirement for a caller-stable idempotency key, with UI key reuse on retries.
- KYC upload client sends the required `documentType` field and now advertises the bucket's 10 MiB limit.
- Payment rails enforce same-origin requests, account access, rate limiting, method validation, and request-bound idempotency.
- Advanced Commerce uses the order-backed payment rail rather than creating a non-executable payment intent without an order.
- Subscription checkout uses CSRF protection, rate limiting and Stripe idempotency.
- Backup manifest SHA-256 verifier with isolated tamper-detection self-test.
- Static runtime-contract audit and scheduled production health monitor.

All changes are in PR #109, draft and unmerged. No database migration has been applied, no Supabase production schema/data has been changed, and no live payment has been initiated.

## Mandatory certification exit criteria

1. Verify both six-file SQL backup sets and manifests; separately back up Auth configuration/data, Storage bucket metadata and object bytes, secrets, and relevant function configuration.
2. Restore both projects into isolated environments and verify schema, constraints, functions, triggers, RLS, data integrity and object references.
3. Reconcile all 42 environment-exclusive migration IDs without rewriting applied history; rehearse any duplicate-version counterpart migration before approval.
4. Apply the wallet wrapper candidate only in isolated Preview, run the transaction and authorization matrix, and inspect ledger/balance reconciliation.
5. Exercise buyer, seller, affiliate, B2B, inventory, Stripe, subscription, wallet, KYC, chat, moderation and LIVE workflows end to end.
6. Implement and test CrediChat group UI/API integration, or remove the feature from launch claims until complete.
7. Verify all production environment variables, Stripe mode/account/webhooks, domains/TLS, rate limits, observability, alert ownership and rollback.
8. Promote only the exact commit that passes all release gates; perform a controlled production smoke test and observe it before opening global traffic.

**Release decision remains BLOCKED until every mandatory criterion has dated, reproducible evidence.**
