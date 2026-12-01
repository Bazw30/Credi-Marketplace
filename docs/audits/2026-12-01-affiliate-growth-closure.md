# Credi Marketplace — Affiliate & Growth Closure

**Date:** 2026-12-01  
**Branch:** `feat/credi-affiliate-growth-closure`  
**Base:** `main`  
**Scope:** affiliate acquisition, referral links, click attribution, checkout hand-off, commissions, settlement, growth campaigns, social distribution and cross-platform launch gates.

## Executive status

This branch closes a concrete defect in public referral-click tracking and adds an idempotent first-party event ledger. It does **not** certify the whole commercial lifecycle. Production remains gated until the migration is applied and verified in a controlled release, the end-to-end scenarios below pass, and the financial / social integrations are proven with provider evidence.

Never report a capability as complete merely because its route, table, UI, or draft record exists.

## Estado real de los ocho ciclos — 2026-12-01

| Ciclo | Estado | Evidencia actual | Bloqueo para certificar |
|---|---|---|---|
| 01 Captación y aprobación | PARTIAL | Formulario y tablas de solicitud existentes | Máquina de estados, revisión administrativa, elegibilidad, notificaciones y auditoría E2E |
| 02 Enlaces y destinos | PARTIAL | Enlaces base y de producto; cambios de tasa protegidos | Validar destinos, persistencia de parámetros y uso de tasa aprobada en checkout |
| 03 Distribución | PARTIAL | Compartir/copiar enlaces | OAuth y publicación externa automática con recibos verificables |
| 04 Atribución | IMPLEMENTED_UNVERIFIED | Evento de clic idempotente y sin IP sin procesar | Integrar todas las entradas, sesión/consentimiento, first/last touch y pruebas reales |
| 05 Conversión | BLOCKED | Checkout Stripe y webhook existentes en código | No hay órdenes ni productos de prueba; falta E2E pago→webhook→orden→ledger |
| 06 Comisiones | PARTIAL | Libro `affiliate_commission_ledger`; tasas por producto protegidas | Confirmar snapshot de tasa por producto y reversos por reembolso/chargeback |
| 07 Liquidación | BLOCKED | Wallet journals, ledger y settlement allocations existen | Conciliación de fondos y pruebas de payout en entorno de prueba |
| 08 Analítica | PARTIAL | Panel lee el libro real y separa estados/monedas | Conciliar con wallet/settlement/Stripe y certificar denominadores, sesiones y campañas |



## Implemented in this branch

1. Adds `affiliate_referral_events`, with a unique per-affiliate idempotency key, optional product-link/session/visitor/user references, UTM dimensions, internal landing path and referrer host. Raw IP addresses are not stored.
2. Adds `record_affiliate_referral_event(...)`, a SECURITY DEFINER RPC with an empty search_path, server-role-only execution, active-affiliate validation, active product-link validation, atomic event insertion and product-link click counter increment.
3. Reworks `POST /api/affiliate` to use the server-only admin client for public referral resolution and the service-role-only RPC, apply a distributed rate limit, validate identifiers, avoid trusting caller-supplied affiliate status, and return a truthful deduplication result.
4. Corrects the existing integration fixture to use `affiliates.code` rather than the non-existent `affiliates.referral_code`.
5. Adds a schema/ACL integration check for the new event ledger.
6. Adds a private, authenticated affiliate analytics endpoint that reads `affiliate_commission_ledger` and groups pending, approved, paid and reversed amounts by currency; it no longer estimates commissions by multiplying gross sales by the current base rate.
7. Makes product-level commission rates read-only in the affiliate workspace and adds a database trigger that blocks affiliate self-modification of `commission_rate_override`; administrator and service-role changes remain possible.

The route accepts `idempotency_key` in JSON or the `Idempotency-Key` header. Clients must reuse the same key when retrying the same logical event. The generated request-id fallback only protects execution within that request; it cannot deduplicate a separately retried request unless the client reuses a key.

## Lifecycle acceptance contract

### 1. Affiliate acquisition and approval

Required states: `draft → submitted → under_review → approved | rejected | needs_information → suspended | terminated`.

Acceptance:
- authenticated applicant identity is bound server-side; never accept an arbitrary user_id from the browser;
- one affiliate profile per eligible user and unique immutable referral code;
- terms/policy version, timestamp and acceptance evidence stored;
- eligibility, age, sanctions/KYC, country and tax requirements evaluated before activation where applicable;
- reviewers have explicit permission, reason codes and immutable audit trail;
- applicants cannot approve themselves, change approval state or set their own base commission;
- suspension blocks new referral tracking and new commissions without deleting historical ledger entries;
- rejection and re-application follow documented rules.

**Not certified:** full application/reviewer state machine, identity/tax eligibility, policy acceptance UX and notification workflow.

### 2. Link generation and destination

Required:
- affiliate-level and product-level links use cryptographically strong, collision-resistant codes;
- destination is allowlisted internal Credi path; reject open redirects, protocol-relative paths and unsafe schemes;
- canonical domain, HTTPS, deep links, UTM metadata and social preview metadata are consistent;
- link ownership and product ownership are enforced server-side;
- link deactivation immediately stops new attribution while preserving historic events;
- commission override is visible as a proposed/approved rate and cannot be self-authorized by an affiliate.

**Known gap:** affiliate users can no longer edit `commission_rate_override` from the workspace; a database guard restricts changes to administrators or trusted service-role automation. The checkout RPC still has not been proven to consume the approved override and snapshot the effective rate. Do not market product-specific rates as effective until a transaction test proves the rate used in the commission record.

### 3. Distribution and social sharing

Existing product sharing supports WhatsApp, Facebook share dialog, X, Telegram, Pinterest, email, native share, and copy-link. Instagram and TikTok actions currently prepare/copy the link; they do not publish automatically.

Acceptance:
- every share URL retains the correct affiliate and product-link identifiers across listing, detail, cart, checkout and payment return;
- previews use correct Open Graph title, image, description and canonical URL;
- sponsored/affiliate disclosure is present and not hidden;
- campaign content has moderation, policy checks and approval;
- automated publication requires a connected account, official provider API permissions, token refresh, provider-specific publishing constraints and delivery receipts;
- failed publication retries are idempotent and do not duplicate posts;
- platform metrics are imported only from authorized provider APIs and clearly labelled by source/time.

**Not certified:** automatic publishing, social account OAuth, provider delivery receipts, imported reach/engagement, and platform-specific conversion APIs.

### 4. Click, visit and attribution

This branch adds an idempotent server-side click event ledger. Acceptance for full attribution:
- distinguish click, landing, signup, qualified lead, checkout-start, purchase, cancellation and refund;
- first-touch and last-touch policy must be explicit, versioned and deterministic;
- persist attribution through the authenticated checkout and order creation without trusting browser commission values;
- support cross-device attribution only where the user explicitly authenticates and the policy permits it;
- define attribution window, consent/legal basis, duplicate/bot filtering and direct-traffic override rules;
- do not store raw IP addresses or unnecessary personal data;
- use event IDs and provider event IDs for deduplication;
- reconcile event totals with product-link counters and order facts.

**Not certified:** full first/last-touch policy, cookie/consent-aware persistence across the entire funnel, bot quality filtering, signup attribution, and conversion reconciliation. The new route records a click when invoked; it does not by itself prove every landing page invokes it.

### 5. Checkout conversion

Required invariant:
- order prices, currency, inventory, buyer, affiliate identity and commission are calculated server-side;
- idempotency key reuse with a different request hash is rejected;
- only paid/settled provider-confirmed orders generate payable commissions;
- webhook signature, account/environment, currency, amount and order association are validated;
- duplicate, delayed and out-of-order webhooks are safe;
- self-referral, inactive affiliate, invalid product link and cancelled order never produce payable commission;
- multi-item orders calculate the commission base under an explicit per-item eligible revenue policy;
- partial refunds reverse only the affected commission basis.

**Not certified:** complete checkout → Stripe webhook → paid order → attribution → ledger E2E, multi-item rate overrides and partial-refund cases.

### 6. Commission engine

Required ledger model:
- immutable accrual, approval, reversal, adjustment and settlement entries;
- rate snapshot, eligible base, currency, rounding policy, order/item, affiliate, attribution, source and policy version captured at calculation time;
- currency precision and FX source/time documented; no implicit mixing of currencies;
- commission rate changes apply prospectively only;
- minimum payout, hold period, chargeback reserve and negative-balance rules documented;
- database uniqueness and transaction boundaries prevent duplicate accrual;
- front-end cannot set rate, amount, balance or status.

**Known gap:** existing commission trigger and ledger need full review for idempotency, rate snapshot, attribution linkage and refund reversal. Estimated dashboard earnings are not proof of payable ledger balance.

### 7. Settlement, wallet and refunds

Required:
- settlement batches have immutable IDs, period, currency, eligible ledger entries and reconciliation totals;
- payout provider reference and idempotency key recorded;
- payout state machine includes created, processing, paid, failed, cancelled and reversed;
- retries never pay twice;
- refund/chargeback creates compensating ledger entries; never edits historical amounts;
- wallet is a projection of immutable journal/ledger entries, not a mutable browser-controlled number;
- reconciliation compares order, Stripe balance transaction, commission ledger, settlement and payout;
- maker-checker approval for high-risk/manual adjustments;
- exportable evidence and audit trail.

**Not certified:** real payout execution, settlement reconciliation, multi-currency payouts, failed payout recovery and complete refund/chargeback reversal. Keep real-money payouts disabled until these pass.

### 8. Analytics and affiliate workspace

Required dashboard metrics:
- clicks, unique sessions, qualified visits, registrations, leads, checkout starts, paid conversions;
- conversion rate with denominator definition;
- gross sales, eligible sales, refunded sales, commission pending/approved/paid/reversed;
- EPC, AOV, refund rate and campaign ROI only when source data is complete;
- date range, timezone, currency and attribution model filters;
- drill-down to event/order/ledger evidence with role-based access;
- clear distinction between estimated, pending, approved and paid values;
- data freshness and missing-source warnings.

**Improved, not yet READY:** the dashboard now reads `affiliate_commission_ledger` through a private server endpoint and groups pending, approved, paid and reversed amounts by currency. It no longer estimates commission from gross sales × the current base rate. This is the commission ledger, but it is not proof of available wallet funds: reconciliation with `wallet_ledger`, `settlement_allocations`, Stripe balance transactions and payout records remains mandatory. The UI explicitly warns that these amounts are not withdrawable balances. The endpoint caps history at 10,000 rows and reports truncation.

## Supabase preflight — 2026-12-01

- Both configured Supabase projects currently report `ACTIVE_HEALTHY`: Production `fusnmvmveqdzmzohhlzm` and Preview `yjxybhpubxhblfyfzlmk`.
- The live migration catalogs contain 231 Production versions and 250 Preview versions. Set comparison found 12 Production-only versions and 31 Preview-only versions (43 divergent version identifiers); do not infer that all Preview-only migrations should be promoted. Reconcile exact SQL content, dependencies and schema before any merge.
- The affiliate commission ledger and related tables exist in both projects with RLS enabled and matching inspected columns.
- Read-only count query: Production has 2 profiles but 0 stores, 0 products, 0 affiliates, 0 orders and 0 commission-ledger entries; Preview currently has 0 profiles, stores, products, affiliates, orders and commission-ledger entries. There are therefore no existing commerce/affiliate records in these projects with which to certify a real end-to-end transaction; isolated test fixtures are required.
- Supabase security checks reported zero critical findings. Production has two warning categories (Leaked Password Protection disabled and six authenticated-callable SECURITY DEFINER functions); Preview has one warning category with 19 authenticated-callable SECURITY DEFINER functions. Review each function body, ACL and authorization contract; do not blanket-revoke or rewrite them. Manual inspection confirmed `public.wallet_refund_order` delegates to `private.wallet_refund_order`, whose body checks `auth.uid()`, `platform_owner`, rate limit and idempotency, and which is not executable by anon/authenticated. The linter warning alone is therefore not proof of an exploitable refund path; continue reviewing the remaining flagged functions individually.
- No `roles.sql`, `schema.sql` or `data.sql` dump has been generated in this work session. The connected database tools provide read-only metadata/SQL access but no complete `pg_dump` export or database credential for a reproducible full backup. This is a hard stop for applying either new migration until a verified backup is created outside this connection.

## Remaining ecosystem closure — do not omit

| Domain | Acceptance gate |
|---|---|
| Identity / RBAC | Auth, recovery, MFA, roles, permissions, session revocation and account lifecycle |
| Seller onboarding | KYC/KYB, legal entity, beneficial owner, bank/payout details and country eligibility |
| Marketplace | Product/service moderation, catalog, pricing, stock reservation, search, variants and returns |
| B2B | RFQs, quotes, negotiation, awards, bulk pricing, tax and delivery terms |
| Orders | State machine, immutable history, cancellations, partial fulfilment and refunds |
| Payments | Stripe test/live separation, signed webhooks, idempotency, disputes and reconciliation |
| Wallet | Double-entry journal, invariants, no negative unauthorized balance, reconciliation |
| Tax | Country-specific VAT/sales tax, invoices, reverse charge and record retention reviewed by qualified advisers |
| LIVE | Real publisher token, room authorization, viewer delivery, chat moderation, product overlays, replay and webhook proof |
| Messaging | Delivery states, retries, spam controls, block/report and private-media authorization |
| Notifications | User preferences, template version, provider receipt, retries and dead-letter handling |
| Search / discovery | Ranking transparency, pagination, abuse resistance and no private data leakage |
| Reviews / reputation | Verified transaction, one policy-compliant review, moderation and appeals |
| AI / Credi Intelligence | Explicit tool permissions, tenant isolation, approvals for financial actions, audit logs and provider fallback |
| Admin / support | Least privilege, maker-checker, impersonation controls, case audit and escalation |
| Media / Storage | Private-by-default sensitive files, MIME/size limits, malware checks and signed URLs |
| Privacy | Consent, data minimization, retention, access/export/deletion workflows and processor register |
| Security | RLS adversarial tests, CSRF, SSRF, rate limits, secrets, dependency/SAST scans and incident response |
| Reliability | Backups, restore drills, queues, retry policy, observability, SLOs and disaster recovery |
| UX / accessibility | Mobile, keyboard, screen readers, contrast, loading/error/empty states and localization |
| Growth | Referral disclosure, campaign moderation, share preview, channel attribution and anti-abuse controls |

## Release gates

A module is **READY** only when all are true:
1. source change is merged into the selected principal repository;
2. migration has been reviewed, backed up, applied to Preview and verified;
3. automated tests pass against the same commit;
4. E2E flow passes with isolated test accounts and provider test mode;
5. security negative tests pass (cross-user access, tampering, replay, duplicate webhook);
6. observability confirms the operation and no unresolved critical errors;
7. Production deployment is READY on the exact approved commit;
8. post-deploy smoke tests pass.

Until then use one of: `IMPLEMENTED_UNVERIFIED`, `PARTIAL`, `BLOCKED`, `READY`. Never use `READY` based on a static code search.

## Safe execution sequence

1. Review this branch and run CI.
2. Review migration diff and run it only in Preview after a fresh backup.
3. Add client-side referral capture to every entry path and prove attribution survives product detail → checkout → order.
4. Repair checkout to apply product-level rate policy and persist attribution snapshots.
5. Make commission ledger accrual idempotent and add refund/chargeback compensating entries.
6. Reconcile attribution-backed dashboard values against the authoritative commission journal, `wallet_ledger`, settlement allocations and Stripe balance transactions before presenting any amount as payable or withdrawable.
7. Complete settlement/payout test-mode reconciliation.
8. Add provider-backed social account publishing only after OAuth scopes and platform review are approved.
9. Run the entire E2E matrix.
10. Promote the exact certified commit through Vercel.

No Production migration, real payment, payout, PR merge or deployment is performed by this branch.
