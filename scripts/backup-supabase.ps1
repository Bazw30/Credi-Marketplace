[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)]
    [ValidatePattern('^age1[0-9a-z]+$')]
    [string]$AgeRecipient,

    [Parameter(Mandatory = $false)]
    [string]$OutputDirectory = (Join-Path $HOME "Credi-Supabase-Backups")
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

function Assert-Command {
    param([Parameter(Mandatory = $true)][string]$Name)
    if (-not (Get-Command $Name -ErrorAction SilentlyContinue)) {
        throw "No se encontró '$Name'. Instala Supabase CLI v2, Docker Desktop y age antes de continuar."
    }
}

function Read-ConnectionUrl {
    param([Parameter(Mandatory = $true)][string]$ProjectLabel)

    $secure = Read-Host "Introduce la URL PostgreSQL Session Pooler de $ProjectLabel (entrada oculta)" -AsSecureString
    if ($secure.Length -lt 12) {
        throw "La conexión de $ProjectLabel está vacía o es demasiado corta."
    }

    $pointer = [IntPtr]::Zero
    try {
        $pointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
        $plain = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer)
        $uri = [Uri]$plain
        if ($uri.Scheme -notin @("postgres", "postgresql")) {
            throw "La URL de $ProjectLabel debe usar postgres:// o postgresql://."
        }
        return $plain
    }
    finally {
        if ($pointer -ne [IntPtr]::Zero) {
            [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer)
        }
        $secure.Dispose()
    }
}

function Invoke-SupabaseDump {
    param(
        [Parameter(Mandatory = $true)][string]$DatabaseUrl,
        [Parameter(Mandatory = $true)][string[]]$Arguments
    )

    # Supabase CLI receives the URL as a child-process argument. Run this only
    # on a trusted, private workstation; do not use a shared or recorded shell.
    & supabase db dump --db-url $DatabaseUrl @Arguments
    if ($LASTEXITCODE -ne 0) {
        throw "supabase db dump terminó con código $LASTEXITCODE."
    }
}

function New-EncryptedProjectBackup {
    param(
        [Parameter(Mandatory = $true)][string]$ProjectLabel,
        [Parameter(Mandatory = $true)][string]$ProjectRef,
        [Parameter(Mandatory = $true)][string]$DatabaseUrl,
        [Parameter(Mandatory = $true)][string]$Destination,
        [Parameter(Mandatory = $true)][string]$Recipient
    )

    $work = Join-Path ([IO.Path]::GetTempPath()) ("credi-" + $ProjectLabel + "-" + [Guid]::NewGuid().ToString("N"))
    New-Item -ItemType Directory -Path $work -Force | Out-Null

    try {
        $roles = Join-Path $work "roles.sql"
        $schema = Join-Path $work "schema.sql"
        $data = Join-Path $work "data.sql"

        Write-Host "Generando roles.sql para $ProjectLabel..."
        Invoke-SupabaseDump -DatabaseUrl $DatabaseUrl -Arguments @("-f", $roles, "--role-only")

        Write-Host "Generando schema.sql para $ProjectLabel..."
        Invoke-SupabaseDump -DatabaseUrl $DatabaseUrl -Arguments @("-f", $schema)

        Write-Host "Generando data.sql para $ProjectLabel..."
        Invoke-SupabaseDump -DatabaseUrl $DatabaseUrl -Arguments @(
            "--data-only", "--use-copy", "-f", $data,
            "-x", "storage.buckets_vectors",
            "-x", "storage.vector_indexes"
        )

        foreach ($file in @($roles, $schema, $data)) {
            if (-not (Test-Path -LiteralPath $file) -or (Get-Item -LiteralPath $file).Length -le 0) {
                throw "Respaldo incompleto: archivo ausente o vacío: $file"
            }
        }

        $sumLines = foreach ($file in @("roles.sql", "schema.sql", "data.sql")) {
            $hash = (Get-FileHash -Algorithm SHA256 -LiteralPath (Join-Path $work $file)).Hash.ToLowerInvariant()
            "$hash  $file"
        }
        $sumLines | Set-Content -LiteralPath (Join-Path $work "SHA256SUMS") -Encoding ascii

        @(
            "project_label=$ProjectLabel"
            "project_ref=$ProjectRef"
            "generated_at_utc=$([DateTime]::UtcNow.ToString('yyyy-MM-ddTHH:mm:ssZ'))"
            "supabase_cli=$((& supabase --version) -join ' ')"
            "backup_type=logical"
            "files=roles.sql,schema.sql,data.sql"
            "storage_object_bytes=NOT_INCLUDED"
        ) | Set-Content -LiteralPath (Join-Path $work "BACKUP-MANIFEST.txt") -Encoding utf8

        $zip = Join-Path $work ("credi-" + $ProjectLabel + ".zip")
        Compress-Archive -Path @(
            (Join-Path $work "roles.sql"),
            (Join-Path $work "schema.sql"),
            (Join-Path $work "data.sql"),
            (Join-Path $work "SHA256SUMS"),
            (Join-Path $work "BACKUP-MANIFEST.txt")
        ) -DestinationPath $zip -CompressionLevel Optimal -Force

        $stamp = [DateTime]::UtcNow.ToString("yyyyMMdd-HHmmss")
        $encrypted = Join-Path $Destination ("credi-" + $ProjectLabel + "-" + $stamp + ".zip.age")

        & age --recipient $Recipient --output $encrypted $zip
        if ($LASTEXITCODE -ne 0 -or -not (Test-Path -LiteralPath $encrypted)) {
            throw "age no pudo cifrar el archivo de $ProjectLabel."
        }

        $encryptedHash = (Get-FileHash -Algorithm SHA256 -LiteralPath $encrypted).Hash.ToLowerInvariant()
        Write-Host "Respaldo cifrado creado: $encrypted"
        return [PSCustomObject]@{
            Project = $ProjectLabel
            ProjectRef = $ProjectRef
            EncryptedFile = $encrypted
            SHA256 = $encryptedHash
            Bytes = (Get-Item -LiteralPath $encrypted).Length
        }
    }
    finally {
        Remove-Item -LiteralPath $work -Recurse -Force -ErrorAction SilentlyContinue
    }
}

Assert-Command -Name "supabase"
Assert-Command -Name "age"

$cli = (& supabase --version) -join " "
if ($LASTEXITCODE -ne 0 -or $cli -notmatch '\bv?2\.') {
    throw "Se requiere Supabase CLI v2 para el parámetro --db-url. Versión detectada: $cli"
}

New-Item -ItemType Directory -Path $OutputDirectory -Force | Out-Null
Write-Warning "Ejecuta este script solo en un equipo privado y confiable. La URL se introduce oculta, pero la CLI la recibe como argumento de proceso."
Write-Warning "No se exportan bytes de Storage, secretos de proveedores, dominios, OAuth/SMTP ni configuración del proyecto."

$productionUrl = Read-ConnectionUrl -ProjectLabel "Producción (fusnmvmveqdzmzohhlzm)"
$previewUrl = Read-ConnectionUrl -ProjectLabel "Preview (yjxybhpubxhblfyfzlmk)"

$results = @()
$results += New-EncryptedProjectBackup -ProjectLabel "production" -ProjectRef "fusnmvmveqdzmzohhlzm" -DatabaseUrl $productionUrl -Destination $OutputDirectory -Recipient $AgeRecipient
$results += New-EncryptedProjectBackup -ProjectLabel "preview" -ProjectRef "yjxybhpubxhblfyfzlmk" -DatabaseUrl $previewUrl -Destination $OutputDirectory -Recipient $AgeRecipient

$manifestPath = Join-Path $OutputDirectory "SHA256SUMS-ENCRYPTED.txt"
$lines = foreach ($result in $results) {
    "$($result.SHA256)  $([IO.Path]::GetFileName($result.EncryptedFile))"
}
$lines | Set-Content -LiteralPath $manifestPath -Encoding ascii

Write-Host ""
Write-Host "Respaldos lógicos cifrados generados:"
$results | Format-Table Project, ProjectRef, Bytes, SHA256 -AutoSize
Write-Host "Verificación: $manifestPath"
Write-Host "Descifra con la clave privada Age custodiada fuera del repositorio y verifica SHA256SUMS antes de aceptar el respaldo."
