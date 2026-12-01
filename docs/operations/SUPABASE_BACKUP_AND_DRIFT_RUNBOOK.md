# Supabase — respaldo y divergencia de migraciones CREDI

Fecha de comprobación: 1 de diciembre de 2026  
Proyectos: Producción `fusnmvmveqdzmzohhlzm`; Preview `yjxybhpubxhblfyfzlmk`.

## 1. Estado verificado de los proyectos

Los dos proyectos respondieron como `ACTIVE_HEALTHY` en la comprobación más reciente.

| Indicador | Producción | Preview |
|---|---:|---:|
| Migraciones remotas | 231 | 250 |
| Tablas visibles por el inventario de Supabase | 214 | 209 |
| Versión de PostgreSQL | 17.11.0.003 | 17.11.0.011 |
| Hallazgos críticos reportados por el linter en la consulta | 0 | 0 |
| Funciones SECURITY DEFINER ejecutables por authenticated señaladas | 6 | 19 |
| Leaked Password Protection | Deshabilitado (warning) | No aparece en la consulta |

La ausencia de hallazgos críticos no significa ausencia de advertencias. Las funciones SECURITY DEFINER deben examinarse una por una según su contrato, controles internos y exposición prevista. No revocar todos los permisos en bloque.

## 2. Divergencia de historial

La comparación de catálogos remotos encontró:

- 219 versiones compartidas.
- 12 versiones registradas solo en Producción.
- 31 versiones registradas solo en Preview.
- 43 identificadores con presencia divergente en al menos uno de los dos entornos.

El árbol de migraciones de esta rama contiene 250 archivos y 250 prefijos únicos. Ocho versiones exclusivas de Preview no tienen archivo local; seis versiones exclusivas de Producción tampoco tienen archivo local. Dos migraciones nuevas de esta rama, `20261201130000` y `20261201140000`, son exclusivamente locales y no están aplicadas en ninguno de los dos proyectos.

Versiones exclusivas de Producción:
`20261106123959`, `20261106130450`, `20261106130552`, `20261106130607`, `20261106131032`, `20261106131148`, `20261126224654`, `20261126225508`, `20261126225519`, `20261126225548`, `20261126225559`, `20261126225706`.

Versiones exclusivas de Preview:
`20260924134300`, `20260924134854`, `20260924134855`, `20261002010000`, `20261002020000`, `20261002030000`, `20261002040000`, `20261003020000`, `20261012080000`, `20261012150000`, `20261031183000`, `20261101090000`, `20261102100000`, `20261104040000`, `20261104040100`, `20261104040200`, `20261104040300`, `20261104040400`, `20261104040500`, `20261104040600`, `20261106130555`, `20261106130610`, `20261106130629`, `20261126224643`, `20261126224746`, `20261126225456`, `20261126225518`, `20261126225547`, `20261126225557`, `20261126225704`, `20261130123250`.

La matriz exacta debe regenerarse desde el catálogo actual y los prefijos locales antes de ejecutar cambios. La diferencia de historial por sí sola no determina qué migración se debe promover: debe compararse su SQL, objetos afectados, dependencias, efectos sobre datos y reversibilidad.


## Diferencias de esquema y Storage que requieren aceptación

Consulta de solo lectura posterior a la recuperación documental:

- Producción: 165 tablas públicas.
- Preview: 166 tablas públicas.
- Las 165 tablas comunes tenían los mismos nombres de columnas en el inventario comparado.
- Preview tiene la tabla adicional `public.product_spatial_assets` (RLS activo y 4 políticas); Producción no la tiene.
- Preview tiene el bucket `product-spatial` como público (50 MiB, MIME glTF/octet-stream/PNG); Producción no lo tiene.
- Ambos entornos muestran `marketplace-media` (público, 500 MiB), `kyc-documents` (privado, 10 MiB) y `kyb-documents` (privado, 10 MiB). La consulta de historial de Producción no encontró una migración que contenga el identificador `kyb-documents`; se debe rastrear si fue creado manualmente o con otra migración.
- El bucket `product-spatial` es público, lo que puede permitir descarga por URL pública al margen de la política RLS de lectura de la tabla. Antes de promover el módulo, definir si solo deben distribuirse modelos aprobados/publicados o si debe utilizarse un bucket privado con URLs firmadas.
- La tabla espacial de Preview mostraba privilegios DML a nivel ACL para anon, aunque sus políticas RLS no conceden filas de escritura a anon. Esta rama añade una migración de hardening y un test SQL para retirar esos permisos excesivos; no se ha aplicado en Preview ni Producción.

Los detalles y SQL exactos están en `docs/operations/SUPABASE_MIGRATION_RECONCILIATION.md`.

## 3. Crear los tres respaldos de ambos proyectos

El script Windows está en `scripts/backup-supabase-projects.ps1`. Requisitos:
- Supabase CLI compatible y Docker Desktop instalado/ejecutándose.
- Cadenas de conexión PostgreSQL de sesión/pooler obtenidas desde Supabase Dashboard > Connect.
- Acceso de base de datos a ambos proyectos.
- Espacio cifrado fuera del repositorio Git.

En la misma sesión de PowerShell, define las variables sin escribirlas en archivos del repositorio:

```powershell
function Set-ProcessSecretFromPrompt {
    param([Parameter(Mandatory=$true)][string]$Name, [Parameter(Mandatory=$true)][string]$Prompt)
    $secure = Read-Host $Prompt -AsSecureString
    $pointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
    try {
        [Environment]::SetEnvironmentVariable(
            $Name,
            [Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer),
            "Process"
        )
    }
    finally {
        [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer)
        $secure.Dispose()
    }
}

Set-ProcessSecretFromPrompt -Name "CREDI_PRODUCTION_DB_URL" -Prompt "Connection string PostgreSQL de Producción"
Set-ProcessSecretFromPrompt -Name "CREDI_PREVIEW_DB_URL" -Prompt "Connection string PostgreSQL de Preview"

try {
    pwsh -NoProfile -File .\\scripts\\backup-supabase-projects.ps1
}
finally {
    Remove-Item Env:CREDI_PRODUCTION_DB_URL -ErrorAction SilentlyContinue
    Remove-Item Env:CREDI_PREVIEW_DB_URL -ErrorAction SilentlyContinue
}
```

Ejecuta:

```powershell
pwsh -NoProfile -File .\scripts\backup-supabase-projects.ps1
```

El script genera para cada proyecto:
- `roles.sql` con `--role-only`.
- `schema.sql` con el dump de esquema.
- `data.sql` con `--use-copy --data-only` y exclusión de los objetos vectoriales administrados indicados por Supabase.
- `manifest.json` con versión CLI, timestamp, tamaños y SHA-256 de los archivos.

La salida se guarda bajo `%USERPROFILE%\CrediBackups\`, fuera del repositorio. Selecciona una ruta en un volumen cifrado (por ejemplo, BitLocker) o utiliza el workflow cifrado si está configurado. El script no imprime ni guarda las cadenas de conexión.

### Alternativa: workflow cifrado en GitHub Actions

El repositorio incluye .github/workflows/credi-supabase-logical-backups.yml, ahora limitado a ejecución manual. Para utilizarlo deben estar configurados previamente:
- GitHub Actions secrets SUPABASE_PRODUCTION_DB_URL y SUPABASE_PREVIEW_DB_URL.
- GitHub Actions variable CREDI_BACKUP_AGE_RECIPIENT con un destinatario público age1...
- La clave privada age correspondiente debe conservarse fuera de GitHub, en un soporte seguro controlado por el propietario.

En GitHub: Actions → Credi Supabase Logical Backups → Run workflow → activar confirm_backup=true. El workflow exporta ambos proyectos, calcula SHA-256, cifra los archivos y publica únicamente los artefactos .age (retención 7 días). Si faltan secretos o el destinatario, la ejecución debe fallar sin crear un respaldo aceptado.

No se ejecutó el workflow en esta sesión; las credenciales de conexión y la clave privada no están disponibles aquí. Una vez descargado el artefacto, descífralo en un equipo autorizado y realiza la restauración aislada antes de aceptarlo como punto de recuperación.

### Alcance que no se debe confundir con respaldo total

El comando oficial `supabase db dump` filtra esquemas administrados por Supabase, entre ellos `auth` y `storage`, además de esquemas de extensiones. En consecuencia, los tres archivos SQL no contienen por sí solos todos los datos internos de Auth ni los objetos binarios de Storage. Para una recuperación integral también debe existir una estrategia validada de backups administrados/PITR para los datos gestionados por Supabase, exportación separada de Storage objects y respaldo de Edge Functions, configuración Auth, secretos y webhooks. No declarar un DR/restore completo basándose únicamente en los tres SQL dumps.

Referencia oficial: [Supabase — Backup and Restore using the CLI](https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore) y [CLI db dump](https://supabase.com/docs/reference/cli/supabase-db-dump).

**Importante:** generar archivos y hashes no equivale a certificar un respaldo. Aún hay que restaurarlos en una base desechable aislada, comprobar estructura, roles, conteos y consultas críticas. Este procedimiento de dump no respalda por sí solo Storage objects, Edge Functions, secretos, configuración de Auth, DNS ni webhooks externos; deben exportarse por separado.

## 4. Clasificación obligatoria antes de tocar migraciones

Por cada una de las 43 versiones divergentes, completar:
- Archivo SQL exacto y checksum.
- Objetos creados/modificados/eliminados.
- Dependencias previas y posteriores.
- Impacto en filas existentes, RLS, ACL, SECURITY DEFINER y triggers.
- Si el cambio ya está aplicado con otra versión/nombre.
- Si se conserva en Producción, se incorpora a Preview, se reemplaza por una migración reconciliadora o se declara obsoleto.
- Prueba en una restauración aislada y plan de rollback.

No ejecutar `db push`, `apply_migration`, `merge_branch`, reset ni promoción de Preview a Producción hasta que:
1. existan los seis SQL respaldos (roles/schema/data para cada proyecto);
2. las seis exportaciones tengan tamaño > 0 y checksum;
3. una restauración aislada termine correctamente;
4. la matriz de 43 divergencias esté revisada;
5. el plan de migración/rollback esté aprobado.

## 5. Qué se puede certificar después

El cierre de base de datos necesita evidencia de:
- restore test de ambos respaldos;
- diff de esquemas y roles antes/después;
- catálogos de tablas, vistas, triggers, funciones, políticas y permisos;
- paridad final del historial de migraciones;
- filas clave comparadas por conteo y checksums cuando proceda;
- advisors de seguridad/performance;
- ausencia de cambios accidentales en datos de Producción.

Hasta que esos elementos existan, el estado del ecosistema debe permanecer **NO CERTIFICADO**.
