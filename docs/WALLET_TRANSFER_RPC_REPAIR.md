# Wallet transfer RPC repair — review and release gate

## Verified runtime discrepancy

A read-only catalog comparison on 2026-11-28 found:

- Production `public.wallet_transfer(uuid,numeric,text,text)` is owned by postgres but is `SECURITY INVOKER`; it calls `private.wallet_transfer`.
- Preview's public function is `SECURITY DEFINER`, but it contains a separate legacy implementation rather than delegating to the private journal-aware implementation.
- The private implementation is `SECURITY DEFINER`, has an empty search_path, and contains recipient activity checks, per-user rate limiting, bounded positive amounts, idempotency locking, deterministic account row-lock ordering, paired debit/credit entries, and a posted-journal balance check.
- Direct `EXECUTE` for `authenticated` and `anon` on the private implementation is denied in both projects.
- The private function's service_role grant differs between projects; this candidate deliberately preserves that grant pending a full backend call-site audit.
- The Production wrapper can fail when an authenticated caller reaches the private helper under invoker rights. Preview can execute, but its duplicate implementation does not use the same journal linkage and validator.

## Candidate migration

`supabase/migrations/20261128230000_fix_wallet_transfer_rpc_security_definer.sql` is a forward-only candidate. It changes the public function into a minimal `SECURITY DEFINER` wrapper owned by postgres, with an empty search_path, delegating to the private canonical implementation. It grants the public RPC only to authenticated and service_role, denies anon, and keeps authenticated/anon from directly executing the private implementation.

The migration includes precondition and postcondition assertions. It has been added to the review branch only. It has **not** been applied to Production or Preview.

## Application-layer correction in this branch

- The wallet API now requires an idempotency key from the body or `Idempotency-Key` header; it no longer silently substitutes a per-request ID.
- The Advanced Commerce wallet UI keeps the same key for retries of the same transfer payload and generates a new key only when the payload changes or the prior operation succeeds.

## Required isolated runtime tests

1. Authenticated sender transfers to an active recipient: exactly one journal with matching debit/credit, same currency and equal amounts.
2. Same idempotency key + same payload: returns the original journal; no second debit, credit, or journal.
3. Same key + changed recipient/amount/currency: rejected as idempotency-key reuse.
4. Insufficient funds, inactive recipient, self-transfer, invalid currency, invalid amount and malformed key: no partial wallet/account/ledger/journal mutation.
5. Concurrent transfers from the same wallet: no negative balance, duplicate journal, or unbalanced journal.
6. Anonymous invocation of the public RPC: denied.
7. Authenticated direct invocation of the private function: denied.
8. Authenticated invocation of the public wrapper: succeeds only for the caller identified by `auth.uid()`.
9. Service-role API path: tested separately against the intended backend authorization contract.
10. Confirm account balances equal the ledger-derived balances after each test and that all posted journals satisfy the database validator.

## Release gate

Do not apply this candidate until both SQL backup sets have valid SHA-256 manifests, an isolated restore succeeds, the migration catalog is reconciled, and the above tests pass. Never use `supabase db push`, `supabase migration repair`, or `supabase db reset` as a shortcut.
