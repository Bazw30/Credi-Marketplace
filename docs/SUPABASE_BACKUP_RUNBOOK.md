# Supabase Production + Preview backup runbook

This runbook is a hard prerequisite for database repair, migration reconciliation, restore drills, or production changes.

## Safety contract

- Export only; do not apply DDL or DML.
- Do not run \`supabase db push\`, \`supabase migration repair\`, or \`supabase db reset\`.
- Create all six files before reviewing or changing migration history:
  - Production: \`roles.sql\`, \`schema.sql\`, \`data.sql\`
  - Preview: \`roles.sql\`, \`schema.sql\`, \`data.sql\`
- Keep the dump directory outside the repository. Never commit or upload raw \`data.sql\` to a public repository.
- Preserve the generated SHA-256 manifest with the backup set.

## Requirements

- Windows PowerShell 5.1+ or PowerShell 7+
- Node.js/npm
- Docker Desktop running
- Supabase database connection strings for both projects, copied from each project's Dashboard > Connect

## Run

From the repository root:

\`\`\`powershell
Set-ExecutionPolicy -Scope Process Bypass
.\scripts\backup-supabase-projects.ps1
\`\`\`

The script prompts separately for the Production and Preview PostgreSQL URLs using hidden input. It writes backups under:

\`\`\`text
$HOME\CrediMarketplace-Backups\<timestamp>\<production|preview>\
\`\`\`

Each project folder contains three SQL dumps and a \`manifest.json\` with file sizes and SHA-256 hashes. The script stops if Docker is unavailable, a dump command fails, or any file is missing/empty.

## Restore validation

Do not restore over either live project. Restore into a disposable isolated PostgreSQL/Supabase environment first, using a single transaction and stop-on-error. Verify:
- role creation and grants,
- schema objects, functions, triggers, policies, constraints and extensions,
- key row counts and referential integrity,
- wallet journal balance invariants,
- auth/storage references and KYC metadata,
- application smoke tests against the isolated restore.

The SQL files are sensitive database exports. Encrypt them at rest and restrict local filesystem access. Share only the manifest and non-sensitive verification summaries unless a secure private transfer path has been agreed.
