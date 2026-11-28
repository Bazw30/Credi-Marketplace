# Supabase migration reconciliation — observed snapshot

**Observed:** 2026-11-28  
**Projects:** Production `fusnmvmveqdzmzohhlzm`; Preview `yjxybhpubxhblfyfzlmk`  
**Method:** read-only Supabase migration registry queries plus GitHub `main` directory inventory.  
**No migration repair, push, reset, DDL, or DML was executed.**

## Registry comparison

| Metric | Count |
|---|---:|
| Production registered versions | 231 |
| Preview registered versions | 249 |
| Shared versions | 219 |
| Production-only versions | 12 |
| Preview-only versions | 30 |
| Local SQL migration files on `main` | 248 |
| Local unique filename prefixes | 248 |
| Local versions absent from both remote registries | 0 |
| Shared versions with different registry names | 0 |

The local directory has unique filename prefixes, but that does **not** mean its contents match the SQL that was applied remotely.

## Production-only versions

| Version | Name | Local SQL file |
|---|---|---|
| `20261106123959` | `production_professional_network_and_feed_preferences` | Present |
| `20261106130450` | `credi_secure_chat_groups_reconciliation` | Present |
| `20261106130552` | `index_uncovered_foreign_keys_reconciliation` | Present |
| `20261106130607` | `restrict_private_operational_tables` | Present |
| `20261106131032` | `fix_order_status_history_trigger_schema` | Present |
| `20261106131148` | `align_live_room_description_not_null` | Present |
| `20261126224654` | `align_client_table_privileges` | **Missing** |
| `20261126225508` | `align_social_advertising_rls_contract` | **Missing** |
| `20261126225519` | `fix_wallet_refund_rpc_security_parity` | **Missing** |
| `20261126225548` | `align_checkout_legacy_rpc` | **Missing** |
| `20261126225559` | `fix_kyc_private_storage_contract` | **Missing** |
| `20261126225706` | `fix_kyc_case_variable_ambiguity` | **Missing** |

## Preview-only versions

| Version | Name | Local SQL file |
|---|---|---|
| `20260924134300` | `wallet_journals_and_refund_schema` | Present |
| `20260924134854` | `settlement_account_bindings_base` | Present |
| `20260924134855` | `settlement_audit_base` | Present |
| `20261002010000` | `marketing_ads_and_audiences_core` | Present |
| `20261002020000` | `profile_verification_photos` | Present |
| `20261002030000` | `marketing_metrics_and_social_integrations` | Present |
| `20261002040000` | `restore_financial_trigger_functions` | Present |
| `20261003020000` | `ai_sessions_core` | Present |
| `20261012080000` | `guard_social_moderation_fields` | Present |
| `20261012150000` | `enable_live_realtime_publication` | Present |
| `20261031183000` | `credi_professional_jobs_and_profiles` | Present |
| `20261101090000` | `credi_secure_chat_groups` | Present |
| `20261102100000` | `social_feed_preferences` | Present |
| `20261104040000` | `restore_preview_commerce_rls_acl_parity` | Present |
| `20261104040100` | `harden_trigger_function_search_paths` | Present |
| `20261104040200` | `restore_credi_live_commerce_schema` | Present |
| `20261104040300` | `platform_owner_profile_guard` | Present |
| `20261104040400` | `fix_credi_pin_generation` | Present |
| `20261104040500` | `restore_missing_preview_private_helpers` | Present |
| `20261104040600` | `restore_private_identity_profile_photos` | Present |
| `20261106130555` | `index_uncovered_foreign_keys_reconciliation` | Present |
| `20261106130610` | `restrict_private_operational_tables` | Present |
| `20261106130629` | `restrict_anon_operation_timeline` | Present |
| `20261126224643` | `align_client_table_privileges` | **Missing** |
| `20261126224746` | `provision_compliance_and_marketplace_storage_buckets` | **Missing** |
| `20261126225456` | `align_social_advertising_rls_contract` | **Missing** |
| `20261126225518` | `fix_wallet_refund_rpc_security_parity` | **Missing** |
| `20261126225547` | `align_checkout_legacy_rpc` | **Missing** |
| `20261126225557` | `fix_kyc_private_storage_contract` | **Missing** |
| `20261126225704` | `fix_kyc_case_variable_ambiguity` | **Missing** |

## Required recovery work

1. Recover the exact six Production-only and seven Preview-only missing SQL files from the original commit/branch/artifact that applied them, or from a trusted private archive. Do not recreate them from their names.
2. Compare the six pairs with similar names but different timestamps byte-for-byte and semantically. A shared feature name does not make two migration versions interchangeable.
3. Review the two separate implementations of `index_uncovered_foreign_keys_reconciliation` and `restrict_private_operational_tables`; they have different version IDs and may not be equivalent.
4. For the 23 Preview-only files present locally, compare the exact file bytes to the deployed source commit and inspect their dependencies and data effects.
5. Only after both SQL backups and a successful isolated restore may a migration plan be approved. Keep applied version IDs immutable; use a new forward-only migration for any required repair.

## Release gate

**BLOCKED.** The remote registries contain 42 environment-exclusive versions and 13 applied migration versions whose SQL files are absent from the current repository. Do not run `supabase db push`, `supabase migration repair`, or `supabase db reset`.
