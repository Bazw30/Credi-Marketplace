[CmdletBinding()]
param(
  [string]$OutputRoot = (Join-Path $HOME "CrediMarketplace-Backups")
)

$ErrorActionPreference = "Stop"
$projects = @(
  @{ Name = "production"; Ref = "fusnmvmveqdzmzohhlzm" },
  @{ Name = "preview"; Ref = "yjxybhpubxhblfyfzlmk" }
)
$buckets = @("marketplace-media", "kyc-documents", "kyb-documents")

function Read-SecretText([string]$Prompt) {
  $secure = Read-Host $Prompt -AsSecureString
  $ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
  try {
    return [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr)
  }
  finally {
    [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr)
    $secure.Dispose()
  }
}

if (-not (Get-Command aws -ErrorAction SilentlyContinue)) {
  throw "AWS CLI no está instalado. Instálalo localmente y vuelve a ejecutar."
}

$stamp = Get-Date -Format "yyyyMMdd-HHmmss"
$backupRoot = Join-Path $OutputRoot ("storage-" + $stamp)
New-Item -ItemType Directory -Force -Path $backupRoot | Out-Null

foreach ($project in $projects) {
  Write-Host ""
  Write-Host "=== Storage backup $($project.Name) / $($project.Ref) ==="

  $endpoint = (Read-Host "Pega el S3 endpoint HTTPS de $($project.Name) desde Supabase Storage Configuration").Trim()
  $region = (Read-Host "Pega la región S3 de $($project.Name) desde Supabase Storage Configuration").Trim()
  $accessKey = (Read-Host "S3 Access Key ID de $($project.Name)").Trim()
  $secretKey = Read-SecretText "S3 Secret Access Key de $($project.Name) (entrada oculta)"

  $uri = $null
  if (-not [Uri]::TryCreate($endpoint, [UriKind]::Absolute, [ref]$uri) -or
      $uri.Scheme -ne "https" -or
      $uri.Host -notlike "*$($project.Ref)*" -or
      $uri.AbsolutePath.TrimEnd("/") -ne "/storage/v1/s3" -or
      [string]::IsNullOrWhiteSpace($region) -or
      [string]::IsNullOrWhiteSpace($accessKey) -or
      [string]::IsNullOrWhiteSpace($secretKey)) {
    $secretKey = $null
    throw "Endpoint, región o credenciales S3 inválidos para $($project.Name)."
  }

  $env:AWS_ACCESS_KEY_ID = $accessKey
  $env:AWS_SECRET_ACCESS_KEY = $secretKey
  $env:AWS_DEFAULT_REGION = $region
  $env:AWS_EC2_METADATA_DISABLED = "true"

  try {
    $bucketManifests = @()
    foreach ($bucket in $buckets) {
      Write-Host "Exportando bucket $bucket..."
      $destination = Join-Path (Join-Path $backupRoot $project.Name) $bucket
      New-Item -ItemType Directory -Force -Path $destination | Out-Null

      $listingText = & aws s3api list-objects-v2 --bucket $bucket --endpoint-url $endpoint --region $region --output json 2>&1 | Out-String
      if ($LASTEXITCODE -ne 0) {
        throw "No fue posible listar $bucket en $($project.Name): $listingText"
      }
      $listing = $listingText | ConvertFrom-Json
      $objects = @($listing.Contents | Where-Object { $_ -and $_.Key })
      $syncOutput = & aws s3 sync "s3://$bucket" $destination --endpoint-url $endpoint --region $region --no-progress --only-show-errors 2>&1 | Out-String
      if ($LASTEXITCODE -ne 0) {
        throw "Falló la descarga de $bucket en $($project.Name): $syncOutput"
      }

      $objectManifest = @()
      foreach ($object in $objects) {
        $relative = ([string]$object.Key).Replace("/", [IO.Path]::DirectorySeparatorChar)
        $localPath = Join-Path $destination $relative
        if (-not (Test-Path -LiteralPath $localPath -PathType Leaf)) {
          throw "Objeto no descargado: $bucket/$($object.Key)"
        }
        $item = Get-Item -LiteralPath $localPath
        if ([int64]$item.Length -ne [int64]$object.Size) {
          throw "Tamaño incorrecto para $bucket/$($object.Key)"
        }
        $hash = Get-FileHash -LiteralPath $localPath -Algorithm SHA256
        $objectManifest += [pscustomobject]@{
          key = [string]$object.Key
          bytes = [int64]$item.Length
          etag = [string]$object.ETag
          last_modified = [string]$object.LastModified
          sha256 = $hash.Hash.ToLowerInvariant()
        }
      }

      $bucketManifests += [pscustomobject]@{
        name = $bucket
        object_count = $objectManifest.Count
        total_bytes = [int64](($objectManifest | Measure-Object -Property bytes -Sum).Sum)
        objects = @($objectManifest)
      }
      Write-Host ("  {0} objetos; {1} bytes" -f $objectManifest.Count, [int64](($objectManifest | Measure-Object -Property bytes -Sum).Sum))
    }

    $projectFolder = Join-Path $backupRoot $project.Name
    New-Item -ItemType Directory -Force -Path $projectFolder | Out-Null
    [pscustomobject]@{
      project = $project.Name
      project_ref = $project.Ref
      endpoint = $endpoint
      region = $region
      created_at_utc = (Get-Date).ToUniversalTime().ToString("o")
      buckets = @($bucketManifests)
      object_count = [int](($bucketManifests | Measure-Object -Property object_count -Sum).Sum)
      total_bytes = [int64](($bucketManifests | Measure-Object -Property total_bytes -Sum).Sum)
    } | ConvertTo-Json -Depth 12 | Set-Content -LiteralPath (Join-Path $projectFolder "manifest.json") -Encoding UTF8

    Write-Host "Storage backup creado: $projectFolder"
  }
  finally {
    $env:AWS_ACCESS_KEY_ID = $null
    $env:AWS_SECRET_ACCESS_KEY = $null
    $env:AWS_DEFAULT_REGION = $null
    $env:AWS_EC2_METADATA_DISABLED = $null
    $accessKey = $null
    $secretKey = $null
  }
}

Write-Host ""
Write-Host "Storage object backups completados: $backupRoot"
Write-Warning "Los manifests contienen nombres de objetos y metadatos potencialmente sensibles. No los subas a Git ni los compartas públicamente."
Write-Warning "Las S3 access keys tienen acceso amplio y omiten RLS. Revócalas en Supabase después de validar los respaldos."
