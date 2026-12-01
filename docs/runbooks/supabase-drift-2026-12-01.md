# Supabase Production / Preview drift — 1 December 2026

**Scope:** read-only comparison of current Supabase catalogs and migration history.  
**Production:** fusnmvmveqdzmzohhlzm (PostgreSQL 17.11.0.003, ACTIVE_HEALTHY).  
**Preview:** yjxybhpubxhblfyfzlmk (PostgreSQL 17.11.0.011, ACTIVE_HEALTHY).  
**Repository baseline:** main, 248 SQL files under supabase/migrations/.  
**No SQL DDL, migration repair, migration push, or application data changes were executed.**

## Executive status

| Catalog | Production | Preview | Result |
|---|---:|---:|---|
| Remote migration versions | 231 | 250 | 43 identifiers differ across the two histories |
| Local migration files (main) | 248 | 248 | 23 local versions not applied in Production; 6 not applied in Preview |
| Remote migration versions with no matching local file | 6 | 8 | Source recovery required |
| Public tables | 165 | 166 | Preview has one extra table |
| Public RLS policies | 313 | 316 | 29 shared policies differ, plus 1/4 environment-only policies |
| Public/private functions | 123 | 121 | 2 Production-only settlement RPCs and 36 differing shared definitions |
| SECURITY DEFINER functions | 65 | 73 | Preview has 8 more; inspect per function |
| Public/private views | 5 | 5 | Same catalog and definition hashes |
| Non-internal triggers | 79 | 79 | Same trigger definitions |
| Extensions | 7 | 5 | Production additionally has hypopg and index_advisor |

A green Supabase security check is not a schema-parity result. Each function and policy difference must be reviewed on its own behavior and ACL.

## 1. Migration-history divergence

### Remote versions present in Production but absent in Preview (12)

```text
20261106123959
20261106130450
20261106130552
20261106130607
20261106131032
20261106131148
20261126224654
20261126225508
20261126225519
20261126225548
20261126225559
20261126225706
```

### Remote versions present in Preview but absent in Production (31)

```text
20260924134300
20260924134854
20260924134855
20261002010000
20261002020000
20261002030000
20261002040000
20261003020000
20261012080000
20261012150000
20261031183000
20261101090000
20261102100000
20261104040000
20261104040100
20261104040200
20261104040300
20261104040400
20261104040500
20261104040600
20261106130555
20261106130610
20261106130629
20261126224643
20261126224746
20261126225456
20261126225518
20261126225547
20261126225557
20261126225704
20261130123250
```

### Local files not recorded remotely

**Present in main, not applied in Production (23):**

```text
20260924134300_wallet_journals_and_refund_schema.sql
20260924134854_settlement_account_bindings_base.sql
20260924134855_settlement_audit_base.sql
20261002010000_marketing_ads_and_audiences_core.sql
20261002020000_profile_verification_photos.sql
20261002030000_marketing_metrics_and_social_integrations.sql
20261002040000_restore_financial_trigger_functions.sql
20261003020000_ai_sessions_core.sql
20261012080000_guard_social_moderation_fields.sql
20261012150000_enable_live_realtime_publication.sql
20261031183000_credi_professional_jobs_and_profiles.sql
20261101090000_credi_secure_chat_groups.sql
20261102100000_social_feed_preferences.sql
20261104040000_restore_preview_commerce_rls_acl_parity.sql
20261104040100_harden_trigger_function_search_paths.sql
20261104040200_restore_credi_live_commerce_schema.sql
20261104040300_platform_owner_profile_guard.sql
20261104040400_fix_credi_pin_generation.sql
20261104040500_restore_missing_preview_private_helpers.sql
20261104040600_restore_private_identity_profile_photos.sql
20261106130555_index_uncovered_foreign_keys_reconciliation.sql
20261106130610_restrict_private_operational_tables.sql
20261106130629_restrict_anon_operation_timeline.sql
```

**Present in main, not applied in Preview (6):**

```text
20261106123959_production_professional_network_and_feed_preferences.sql
20261106130450_credi_secure_chat_groups_reconciliation.sql
20261106130552_index_uncovered_foreign_keys_reconciliation.sql
20261106130607_restrict_private_operational_tables.sql
20261106131032_fix_order_status_history_trigger_schema.sql
20261106131148_align_live_room_description_not_null.sql
```

**Remote versions with no corresponding local SQL file:**

Production:
```text
20261126224654
20261126225508
20261126225519
20261126225548
20261126225559
20261126225706
```

Preview:
```text
20261126224643
20261126224746
20261126225456
20261126225518
20261126225547
20261126225557
20261126225704
20261130123250
```

These orphan history identifiers are not proof that the underlying SQL files never existed. They may reflect removed, renamed, or manually applied migrations. Recover their original source/definitions from PRs, CI artifacts, Supabase history/backup, and Git commits. Never invent replacement SQL from version numbers.

## 2. Public table and column differences

- Production exposes 165 public tables; Preview exposes 166.
- public.product_spatial_assets exists only in Preview, with four policies there. It is not in the current Production public table catalog.
- Nine shared public tables use different but apparently equivalent text-trimming check expressions (TRIM(BOTH FROM value) in Production versus btrim(value) in Preview): chat_live_blocked_keywords, chat_live_giveaways, marketing_ad_sets, marketing_ads, marketing_audiences, marketing_campaigns, marketing_creatives, marketing_experiment_variants, marketing_experiments.
- Across all inspected schemas, Production additionally has seven date partitions of realtime.messages (28 November–4 December 2026); Preview has an internal supabase_migrations.schema_migrations_backup_20261104 table. Treat these as managed/internal objects, not candidates for manual copying or deletion.
- All public tables returned by the catalog inventory reported RLS enabled. This does not establish that their policies are correct.

## 3. Function and RPC differences

The public/private function catalog contains 123 identities in Production and 121 in Preview. Production alone has:
- public.pay_settlement_allocation(p_allocation_id uuid, p_idempotency_key text)
- public.reverse_settlement_allocation(p_allocation_id uuid, p_reason text, p_idempotency_key text)

Thirty-six shared function identities differ by body language, SECURITY DEFINER mode, or function search_path. Twelve shared functions differ specifically in whether they are SECURITY DEFINER. Examples requiring security review:
- public.wallet_transfer(...): SECURITY INVOKER in Production, SECURITY DEFINER in Preview.
- public.get_credi_contact(text) and public.get_credi_contact_by_pin(text): INVOKER in Production, DEFINER in Preview.
- public.ensure_my_credi_pin() and public.set_my_credi_phone(text): INVOKER in Production, DEFINER in Preview.
- public.accept_negotiation(...), public.create_b2b_award(...), public.create_credichat_direct_conversation(...), and call-status helpers are also INVOKER in Production but DEFINER in Preview.
- public.prevent_affiliate_self_referral() is DEFINER in Production but not in Preview.

The two settlement RPCs missing from Preview are a material financial-path gap. Do not promote or replace them until source, caller contracts, idempotency, ledger effects, and ACL have been recovered and tested.

For the sampled high-risk RPCs, anon execution was denied in both projects except Preview's trigger function public.prevent_affiliate_self_referral(), which inherited PUBLIC EXECUTE. It is a trigger function, so it cannot be called as a normal RPC; nevertheless, its ACL should be normalized in a reviewed migration. This is not a reason to run a blanket revoke across all functions.

## 4. RLS policy differences

Production has 313 policies; Preview has 316. There are 29 shared policy definitions that differ, one policy only in Production, and four policies only in Preview. Material examples:
- Preview's chat_live_products write policies additionally require an active product, positive stock, and an active store owned by the host. Production's corresponding write policy checks room host ownership but lacks those commerce conditions.
- Production uses private.credichat_is_member in some call/conversation policies while Preview uses a public helper.
- Production's affiliate click and B2B crypto payment read policies include an admin allowance absent in Preview.
- Preview has product_spatial_assets owner/read policies; Production has the tax_collections_deny_clients policy absent from Preview.

The full policy expressions, roles, commands, USING, and WITH CHECK values were compared from pg_policies. They are intentionally not collapsed into a single "same/different" score: some are cosmetic nested auth.uid() expressions, while others change authorization materially.

## 5. Live data snapshot (read-only counts)

| Dataset | Production | Preview |
|---|---:|---:|
| Auth users | 2 | 0 |
| Profiles | 2 | 0 |
| Stores | 0 | 0 |
| Products | 0 | 0 |
| Orders | 0 | 0 |
| Wallet accounts | 1 | 0 |
| Wallet ledger rows | 0 | 0 |
| Wallet journals | 0 | 0 |
| Settlement allocations | 0 | 0 |
| Affiliate commission ledger rows | 0 | 0 |
| LIVE rooms | 11 | 0 |
| LIVE chat messages | 0 | 0 |

Current commercial data cannot certify a real financial journey: there are no stores/products/orders, wallet journal entries, settlement allocations, or commission entries. Build synthetic sandbox journeys with two isolated users/stores and test provider accounts; do not generate fake "production" money rows.

Production has 11 LIVE room records but no LIVE chat messages. Room records alone do not prove a publisher, media ingest, playback, HLS delivery, LiveKit session, webhook verification, or replay. Preview has no LIVE room records.

## 6. Raw IP retention — active production finding

Read-only checks found:
- public.audit_logs.ip_address exists in both databases.
- public.write_audit_log still has a p_ip_address parameter in both.
- Zero existing audit log rows currently have a non-null ip_address in either project.
- Production public.api_rate_limits has **7 keys matching an IPv4-address pattern**; Preview has 0 such keys.

The HMAC helper and forward migration in PR #118 are not deployed. Until reviewed backups exist and the migration is applied deliberately, Production continues to have a schema that permits raw IP persistence and contains seven matching rate-limit keys. This count is a privacy/security finding; no actual IP values are included in this report.

## 7. Required order of repair

1. Configure and run the encrypted logical backup workflow in .github/workflows/credi-supabase-logical-backups.yml. Verify six SQL files and checksums; retain encrypted artifacts outside GitHub; separately preserve Storage object bytes and platform configuration.
2. Complete a restoration rehearsal on a disposable Postgres 17 Supabase-compatible target. Do not use Production or Preview as a restore test.
3. Recover the 14 remote migration versions without local SQL source, and review the 43 history-divergent versions with their commit/PR provenance.
4. Compare full table/column/type/constraint/index/trigger/view/function/RLS/ACL catalog definitions and classify every difference into canonical source state, intentional environment-specific state, or defect.
5. Establish one canonical migration lineage from an empty local Postgres 17 stack. Replay every migration and test the schema from scratch.
6. Only after backup acceptance and a reviewed dry run, decide which forward migrations are appropriate for Preview and Production. Do not use a blanket repair or db push.
7. Re-run security advisors and two-user RLS/ACL tests, then certify payment and LIVE journeys with provider sandbox evidence.

## 8. Prohibited operations until backup and source recovery

No migration repair, db push, apply_migration, db reset --linked, schema DDL, table deletion, or blanket function/policy grants. The two environments have material security and financial differences; making version counters equal would conceal drift rather than resolve it.
