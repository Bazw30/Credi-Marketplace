[CmdletBinding()]
param(
  [string]$OutputRoot = (Join-Path $HOME "CrediMarketplace-Backups")
)

$ErrorActionPreference = "Stop"
$repoRoot = (Get-Location).Path

function Read-DatabaseUrl([string]$Label) {
  $secure = Read-Host "Pega la cadena de conexión de $Label (entrada oculta)" -AsSecureString
  $ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
  try {
    return [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr)
  }
  finally {
    [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr)
    $secure.Dispose()
  }
}

function Invoke-Dump([string[]]$Arguments, [string]$Description) {
  Write-Host "Exportando $Description..."
  & npx --yes supabase@latest @Arguments
  if ($LASTEXITCODE -ne 0) {
    throw "Falló $Description (exit code $LASTEXITCODE). No se considera backup válido."
  }
}

if (-not (Get-Command npx -ErrorAction SilentlyContinue)) {
  throw "Node.js/npm no está disponible. Instala Node.js LTS y vuelve a ejecutar."
}
if (-not (Get-Command docker -ErrorAction SilentlyContinue)) {
  throw "Docker Desktop no está instalado o docker no está en PATH."
}
& docker info *> $null
if ($LASTEXITCODE -ne 0) {
  throw "Docker Desktop no está iniciado. Inícialo y vuelve a ejecutar."
}

$stamp = Get-Date -Format "yyyyMMdd-HHmmss"
$backupRoot = Join-Path $OutputRoot $stamp
New-Item -ItemType Directory -Force -Path $backupRoot | Out-Null

$projects = @(
  @{ Name = "production"; Ref = "fusnmvmveqdzmzohhlzm" },
  @{ Name = "preview"; Ref = "yjxybhpubxhblfyfzlmk" }
)

foreach ($project in $projects) {
  Write-Host ""
  Write-Host "=== Backup $($project.Name) / $($project.Ref) ==="
  $dbUrl = Read-DatabaseUrl $project.Name
  if ([string]::IsNullOrWhiteSpace($dbUrl) -or $dbUrl -notmatch '^postgres(ql)?://') {
    throw "La cadena de conexión de $($project.Name) no parece una URL PostgreSQL."
  }

  $folder = Join-Path $backupRoot $project.Name
  New-Item -ItemType Directory -Force -Path $folder | Out-Null
  $roles = Join-Path $folder "roles.sql"
  $schema = Join-Path $folder "schema.sql"
  $data = Join-Path $folder "data.sql"

  try {
    Invoke-Dump @("db", "dump", "--db-url", $dbUrl, "-f", $roles, "--role-only") "$($project.Name): roles.sql"
    Invoke-Dump @("db", "dump", "--db-url", $dbUrl, "-f", $schema) "$($project.Name): schema.sql"
    Invoke-Dump @("db", "dump", "--db-url", $dbUrl, "-f", $data, "--use-copy", "--data-only") "$($project.Name): data.sql"
  }
  finally {
    $dbUrl = $null
    Remove-Variable dbUrl -ErrorAction SilentlyContinue
  }

  $files = @($roles, $schema, $data)
  foreach ($file in $files) {
    if (-not (Test-Path -LiteralPath $file) -or (Get-Item -LiteralPath $file).Length -le 0) {
      throw "Backup incompleto: falta el archivo o está vacío: $file"
    }
  }

  $manifestFiles = foreach ($file in $files) {
    $item = Get-Item -LiteralPath $file
    $hash = Get-FileHash -LiteralPath $file -Algorithm SHA256
    [pscustomobject]@{
      name = $item.Name
      bytes = $item.Length
      sha256 = $hash.Hash.ToLowerInvariant()
    }
  }

  [pscustomobject]@{
    project = $project.Name
    project_ref = $project.Ref
    created_at_utc = (Get-Date).ToUniversalTime().ToString("o")
    files = @($manifestFiles)
  } | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath (Join-Path $folder "manifest.json") -Encoding UTF8

  Write-Host "Backup verificado localmente: $folder"
}

Write-Host ""
Write-Host "Backups completados. Ubicación: $backupRoot"
Write-Host "No se ha ejecutado ninguna migración ni se ha modificado la base de datos."
Write-Warning "roles.sql, schema.sql y data.sql contienen información sensible. No los subas a Git ni a un repositorio público."
