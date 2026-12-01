# Supabase Production + Preview backup runbook

This runbook is a hard prerequisite for database repair, migration reconciliation, restore drills, or production changes.

## Safety contract

- Export only; do not apply DDL or DML.
- Do not run `supabase db push`, `supabase migration repair`, or `supabase db reset`.
- Create all six SQL files before reviewing or changing migration history:
  - Production: `roles.sql`, `schema.sql`, `data.sql`
  - Preview: `roles.sql`, `schema.sql`, `data.sql`
- Keep the dump directory outside the repository. Never commit or upload raw `data.sql` to a public repository.
- Preserve the generated SHA-256 manifest with the backup set.

## Requirements

- Windows PowerShell 5.1+ or PowerShell 7+
- Node.js/npm
- Docker Desktop running
- Supabase database connection strings for both projects, copied from each project's Dashboard > Connect

## Run

From the repository root:

```powershell
Set-ExecutionPolicy -Scope Process Bypass
.\scripts\backup-supabase-projects.ps1
```

The script prompts separately for the Production and Preview PostgreSQL URLs using hidden input. It writes backups under:

```text
$HOME\CrediMarketplace-Backups\<timestamp>\<production|preview>\
```

**Credential handling:** hidden PowerShell input prevents the URL from being echoed in the terminal, but the current script passes the URL to the Supabase CLI as a process argument. Run it only on a trusted local machine with access restricted to the user account; do not run it on a shared host, record process command lines, or paste connection strings into chat. This is not equivalent to keeping the password out of the process command line.

Each project folder contains three SQL dumps and a `manifest.json` with file sizes and SHA-256 hashes. The script stops if Docker is unavailable, a dump command fails, or any file is missing/empty.

## Verify the six SQL dumps

After the script finishes, from the repository root run:

```powershell
node scripts/verify-supabase-backup-manifests.mjs "$HOME\CrediMarketplace-Backups\<timestamp>"
```

The verifier checks both project refs, all six files, byte counts, and SHA-256 hashes. It never prints SQL contents. Its isolated self-test can be run with:

```powershell
node scripts/verify-supabase-backup-manifests.mjs --self-test
```


## Supabase Storage object backup (separate from SQL dumps)

The SQL backup does not contain the actual file bytes stored in Supabase Storage. Back up the three buckets separately for both projects.

Requirements:
- AWS CLI installed locally.
- S3 protocol enabled in each Supabase project's Storage configuration.
- S3 endpoint and region copied from the project's Storage > Configuration > S3 section.
- A generated S3 Access Key ID and Secret Access Key for each project.

Run from the repository root:

```powershell
.\scripts\backup-supabase-storage.ps1
```

The script exports `marketplace-media`, `kyc-documents` and `kyb-documents` from Production and Preview. It downloads objects, checks each downloaded file size, calculates SHA-256, and records object keys, ETags, last-modified times, content types, cache headers and custom metadata in per-project manifests.

Verify the object backups:

```powershell
node scripts/verify-supabase-storage-backup.mjs "$HOME\CrediMarketplace-Backups\storage-<timestamp>"
```

The verifier checks every object file, byte count, SHA-256, bucket totals and project identity. Its isolated self-test can be run with:

```powershell
node scripts/verify-supabase-storage-backup.mjs --self-test
```

**Critical credential warning:** Supabase S3 access keys provide broad access across Storage buckets and bypass RLS. Use them only on a trusted local machine, never put them in GitHub Actions or chat, and revoke the temporary keys after the backup is verified. The Storage manifests contain object keys and metadata that may reveal user or KYC information; keep them private and encrypted.

The S3 protocol must be enabled in Storage settings. Use the exact endpoint and region shown by Supabase; do not guess them. See the official [S3 compatibility guide](https://supabase.com/docs/guides/storage/s3/compatibility), [S3 authentication guide](https://supabase.com/docs/guides/storage/s3/authentication), and [object download guide](https://supabase.com/docs/guides/storage/management/download-objects).

## Restore validation

Do not restore over either live project. Restore into a disposable isolated PostgreSQL/Supabase environment first, using a single transaction and stop-on-error. Verify:
- role creation and grants,
- schema objects, functions, triggers, policies, constraints and extensions,
- key row counts and referential integrity,
- wallet journal balance invariants,
- auth/storage references and KYC metadata,
- application smoke tests against the isolated restore.

**Coverage limitation:** SQL dumps are not a complete platform backup. In particular, object bytes stored in Supabase Storage are not contained in PostgreSQL SQL dumps. Verify separately how Auth-managed data, Storage metadata, bucket configuration, secrets, Edge Function configuration, and object bytes are backed up for the current Supabase CLI version and project setup. Do not certify a restore drill until those separate components have been included or explicitly documented as out of scope.

The SQL files are sensitive database exports. Encrypt them at rest and restrict local filesystem access. Share only the two manifests and non-sensitive verification summaries unless a secure private transfer path has been agreed.
