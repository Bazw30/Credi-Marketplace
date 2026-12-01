# Supabase migration reconciliation — verified source recovery

**Observed:** 2026-11-28  
**Projects:** Production `fusnmvmveqdzmzohhlzm`; Preview `yjxybhpubxhblfyfzlmk`  
**Method:** read-only Supabase migration registry queries plus GitHub directory/blob inventory.  
**No migration repair, push, reset, DDL, or DML was executed.**

## Registry comparison

| Metric | Count |
|---|---:|
| Production registered versions | 231 |
| Preview registered versions | 249 |
| Shared versions | 219 |
| Production-only versions | 12 |
| Preview-only versions | 30 |
| Union of remote version IDs | 261 |
| Local SQL files on the review branch after recovery | 262 |
| Local unique filename prefixes | 262 |
| Remote registered versions still missing local SQL source | 0 |
| Local versions absent from both remote registries | 1 (the new, unapplied wallet repair candidate) |

The current `main` branch had 248 SQL files. Thirteen missing applied migration files were recovered byte-for-byte from the repository branch `fix/credi-002-003-pgatap-wallet-ci-20261126` and restored to the review branch `chore/self-healing-safety-gates`. Their blob SHAs were checked against that source branch. The PR branch now contains all 261 version IDs registered in either remote project.

**This restores source-file coverage only. It does not reconcile the two remote histories or authorize applying any pending migration.** Main remains unchanged until the PR is reviewed and merged.

## Recovered Production-only versions

| Version | Name | Source |
|---|---|---|
| `20261106123959` | `production_professional_network_and_feed_preferences` | Existing local file |
| `20261106130450` | `credi_secure_chat_groups_reconciliation` | Existing local file |
| `20261106130552` | `index_uncovered_foreign_keys_reconciliation` | Existing local file |
| `20261106130607` | `restrict_private_operational_tables` | Existing local file |
| `20261106131032` | `fix_order_status_history_trigger_schema` | Existing local file |
| `20261106131148` | `align_live_room_description_not_null` | Existing local file |
| `20261126224654` | `align_client_table_privileges` | Recovered |
| `20261126225508` | `align_social_advertising_rls_contract` | Recovered |
| `20261126225519` | `fix_wallet_refund_rpc_security_parity` | Recovered |
| `20261126225548` | `align_checkout_legacy_rpc` | Recovered |
| `20261126225559` | `fix_kyc_private_storage_contract` | Recovered |
| `20261126225706` | `fix_kyc_case_variable_ambiguity` | Recovered |

## Recovered Preview-only versions

| Version | Name | Source |
|---|---|---|
| `20260924134300` | `wallet_journals_and_refund_schema` | Existing local file |
| `20260924134854` | `settlement_account_bindings_base` | Existing local file |
| `20260924134855` | `settlement_audit_base` | Existing local file |
| `20261002010000` | `marketing_ads_and_audiences_core` | Existing local file |
| `20261002020000` | `profile_verification_photos` | Existing local file |
| `20261002030000` | `marketing_metrics_and_social_integrations` | Existing local file |
| `20261002040000` | `restore_financial_trigger_functions` | Existing local file |
| `20261003020000` | `ai_sessions_core` | Existing local file |
| `20261012080000` | `guard_social_moderation_fields` | Existing local file |
| `20261012150000` | `enable_live_realtime_publication` | Existing local file |
| `20261031183000` | `credi_professional_jobs_and_profiles` | Existing local file |
| `20261101090000` | `credi_secure_chat_groups` | Existing local file |
| `20261102100000` | `social_feed_preferences` | Existing local file |
| `20261104040000` | `restore_preview_commerce_rls_acl_parity` | Existing local file |
| `20261104040100` | `harden_trigger_function_search_paths` | Existing local file |
| `20261104040200` | `restore_credi_live_commerce_schema` | Existing local file |
| `20261104040300` | `platform_owner_profile_guard` | Existing local file |
| `20261104040400` | `fix_credi_pin_generation` | Existing local file |
| `20261104040500` | `restore_missing_preview_private_helpers` | Existing local file |
| `20261104040600` | `restore_private_identity_profile_photos` | Existing local file |
| `20261106130555` | `index_uncovered_foreign_keys_reconciliation` | Existing local file |
| `20261106130610` | `restrict_private_operational_tables` | Existing local file |
| `20261106130629` | `restrict_anon_operation_timeline` | Existing local file |
| `20261126224643` | `align_client_table_privileges` | Recovered |
| `20261126224746` | `provision_compliance_and_marketplace_storage_buckets` | Recovered |
| `20261126225456` | `align_social_advertising_rls_contract` | Recovered |
| `20261126225518` | `fix_wallet_refund_rpc_security_parity` | Recovered |
| `20261126225547` | `align_checkout_legacy_rpc` | Recovered |
| `20261126225557` | `fix_kyc_private_storage_contract` | Recovered |
| `20261126225704` | `fix_kyc_case_variable_ambiguity` | Recovered |

## Duplicate logical names with different environment version IDs

Six pairs have different migration version IDs but identical Git blob SHA-1s, so their SQL file contents are byte-identical:

| Preview version | Production version | Migration name |
|---|---|---|
| `20261126224643` | `20261126224654` | `align_client_table_privileges` |
| `20261126225456` | `20261126225508` | `align_social_advertising_rls_contract` |
| `20261126225518` | `20261126225519` | `fix_wallet_refund_rpc_security_parity` |
| `20261126225547` | `20261126225548` | `align_checkout_legacy_rpc` |
| `20261126225557` | `20261126225559` | `fix_kyc_private_storage_contract` |
| `20261126225704` | `20261126225706` | `fix_kyc_case_variable_ambiguity` |

These IDs are not interchangeable and must not be rewritten. Each project has applied one version of each pair and not the other. Even though the contents are identical, the counterpart would still be pending in the other project's registry. Do not apply it automatically; rehearse the duplicate execution in an isolated restore and verify the SQL effects first.

The Preview-only bucket provisioning migration is also recovered. A read-only query confirmed that the three intended buckets already exist in both projects with the expected privacy, size and MIME configuration; therefore this migration is not evidence that either project is missing those bucket rows.

## Runtime findings tied to recovered migrations

- The six paired files have identical source blobs, but this alone does not prove their effects are safe to replay.
- The checkout legacy RPC migration replaces a security-definer checkout function and adjusts execute grants; its body includes transactional order/inventory/ledger operations when called. Validate the function contract and rollback behavior in isolation before any replay.
- The KYC private-storage and variable-ambiguity migrations replace private KYC function bodies and assert ACL/variable contracts. The KYC upload UI/API contract was separately corrected in this review branch.

## Release gate

**Migration source coverage: PASS on the review branch. Migration-history reconciliation: BLOCKED.** The two projects still have 12 and 30 environment-exclusive version IDs. Both SQL backup sets, isolated restore, semantic review, and an explicit migration plan remain mandatory. Do not run `supabase db push`, `supabase migration repair`, or `supabase db reset`.
