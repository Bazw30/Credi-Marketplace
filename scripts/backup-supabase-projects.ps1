[CmdletBinding()]
param(
    [string]$OutputRoot = (Join-Path $env:USERPROFILE "CrediBackups")
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

$projects = @(
    @{ Name = "production"; Ref = "fusnmvmveqdzmzohhlzm"; UrlVariable = "CREDI_PRODUCTION_DB_URL" },
    @{ Name = "preview"; Ref = "yjxybhpubxhblfyfzlmk"; UrlVariable = "CREDI_PREVIEW_DB_URL" }
)

function Invoke-SupabaseDump {
    param(
        [Parameter(Mandatory = $true)][string]$DatabaseUrl,
        [Parameter(Mandatory = $true)][string]$OutputFile,
        [ValidateSet("roles", "schema", "data")][string]$Kind
    )

    $arguments = @("db", "dump", "--db-url", $DatabaseUrl, "-f", $OutputFile)
    switch ($Kind) {
        "roles" { $arguments += "--role-only" }
        "data" { $arguments += @("--use-copy", "--data-only", "-x", "storage.buckets_vectors", "-x", "storage.vector_indexes") }
        "schema" { }
    }

    & supabase @arguments
    if ($LASTEXITCODE -ne 0) { throw ("Supabase CLI failed while creating " + $Kind + ".sql (exit " + $LASTEXITCODE + ").") }
    if (-not (Test-Path -LiteralPath $OutputFile -PathType Leaf)) { throw "Backup file was not created: $OutputFile" }

    $file = Get-Item -LiteralPath $OutputFile
    if ($file.Length -le 0) { throw "Backup file is empty: $OutputFile" }

    return @{
        name = $file.Name
        bytes = $file.Length
        sha256 = (Get-FileHash -LiteralPath $OutputFile -Algorithm SHA256).Hash
    }
}

if (-not (Get-Command supabase -ErrorAction SilentlyContinue)) {
    throw "Supabase CLI is missing. Install it and verify 'supabase --version'."
}
if (-not (Get-Command docker -ErrorAction SilentlyContinue)) {
    throw "Docker Desktop is required by the Supabase CLI database dump workflow."
}
& docker info *> $null
if ($LASTEXITCODE -ne 0) { throw "Docker is installed but not running. Start Docker Desktop and retry." }

$cliVersion = (& supabase --version | Out-String).Trim()
if ($LASTEXITCODE -ne 0 -or -not $cliVersion) { throw "Unable to determine Supabase CLI version." }

$timestamp = (Get-Date).ToUniversalTime().ToString("yyyyMMdd-HHmmssZ")
$runRoot = Join-Path $OutputRoot $timestamp
New-Item -ItemType Directory -Path $runRoot -Force | Out-Null

foreach ($project in $projects) {
    $dbUrl = [Environment]::GetEnvironmentVariable($project.UrlVariable, "Process")
    if ([string]::IsNullOrWhiteSpace($dbUrl)) {
        throw "Missing $($project.UrlVariable). Set it for this PowerShell process; never commit connection strings."
    }

    $projectDir = Join-Path $runRoot "$($project.Name)-$($project.Ref)"
    New-Item -ItemType Directory -Path $projectDir -Force | Out-Null
    Write-Host "Backing up $($project.Name) ($($project.Ref))..."

    $files = @()
    foreach ($kind in @("roles", "schema", "data")) {
        $outputFile = Join-Path $projectDir "$kind.sql"
        $files += Invoke-SupabaseDump -DatabaseUrl $dbUrl -OutputFile $outputFile -Kind $kind
    }

    $manifest = [ordered]@{
        project_name = $project.Name
        project_ref = $project.Ref
        created_at_utc = [DateTime]::UtcNow.ToString("o")
        supabase_cli_version = $cliVersion
        database_url_stored = $false
        files = $files
        restore_tested = $false
        notes = @(
            "The Supabase CLI filters managed schemas including auth and storage; these SQL dumps alone are not a full Auth or Storage recovery. Export/restore managed Auth data and Storage objects through a separately validated supported procedure.",
            "Edge Functions, Auth provider settings, secrets, DNS and external webhooks require separate backup procedures.",
            "Restore into an isolated disposable target before treating this snapshot as a verified recovery point."
        )
    }

    $manifestPath = Join-Path $projectDir "manifest.json"
    $manifest | ConvertTo-Json -Depth 8 | Set-Content -LiteralPath $manifestPath -Encoding UTF8
    Write-Host "Backup files created for $($project.Name)."
}

$summaryPath = Join-Path $runRoot "BACKUP_SUMMARY.txt"
@(
    "Credi Marketplace Supabase database backup",
    "Created UTC: $([DateTime]::UtcNow.ToString('o'))",
    "Supabase CLI: $cliVersion",
    "",
    "Each project directory contains roles.sql, schema.sql, data.sql, and manifest.json.",
    "All three SQL files are hashed in the manifest.",
    "Restore has NOT been tested by this script.",
    "Keep this directory encrypted and outside the Git repository."
) | Set-Content -LiteralPath $summaryPath -Encoding UTF8

Write-Host ""
Write-Host "Backup export completed. Restore test is still required."
Write-Host "Backup root: $runRoot"
Write-Host "Do not send database URLs, passwords, or SQL backups in chat."
