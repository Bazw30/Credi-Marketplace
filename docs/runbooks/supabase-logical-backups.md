# Respaldos lógicos verificados de Supabase — Credi Marketplace

## Estado actual

La organización Supabase consultada está en plan **Free**. No se debe presuponer que hay respaldos diarios gestionados ni descargables. La vía oficial para generar los tres archivos solicitados es Supabase CLI `db dump`. Las conexiones de GitHub-hosted runners deben preferir el Session Pooler cuando corresponda porque los runners hospedados solo tienen IPv4; los enlaces directos pueden ser IPv6. Referencias:
- https://supabase.com/docs/guides/platform/backups
- https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore
- https://supabase.com/docs/guides/deployment/ci/backups

**No existe todavía un respaldo descargado por este runbook.** La ejecución queda bloqueada hasta que el propietario configure las credenciales privadas de la base de datos y la clave pública Age en GitHub.

## Credenciales que debe configurar el propietario

En el repositorio GitHub, Settings → Secrets and variables → Actions:

**Repository secrets**
- `SUPABASE_PRODUCTION_DB_URL`: cadena PostgreSQL Session Pooler de Producción `fusnmvmveqdzmzohhlzm`.
- `SUPABASE_PREVIEW_DB_URL`: cadena PostgreSQL Session Pooler de Preview `yjxybhpubxhblfyfzlmk`.

**Repository variable**
- `CREDI_BACKUP_AGE_RECIPIENT`: clave pública Age del destinatario de respaldo. No introducir una clave privada en GitHub.

No pegar contraseñas ni cadenas de conexión en Issues, PRs, archivos versionados o mensajes de chat.

## Generar la clave de cifrado en un equipo controlado

Instalar Age desde su fuente oficial y ejecutar:

```bash
age-keygen -o credi-backup-key.txt
age-keygen -y credi-backup-key.txt
```

El segundo comando imprime el destinatario público `age1...`; guárdalo como variable GitHub `CREDI_BACKUP_AGE_RECIPIENT`. Protege la clave privada `credi-backup-key.txt` fuera del repositorio y conserva una copia segura offline. Sin la clave privada correspondiente no será posible descifrar los artefactos.

## Alternativa local para Windows

El repositorio incluye `scripts/backup-supabase.ps1`. Esta alternativa no depende de que el workflow esté en la rama predeterminada de GitHub.

Requisitos: PowerShell 7 recomendado, Supabase CLI v2, Docker Desktop, Age y conectividad de red hacia ambos endpoints Session Pooler.

1. Genera y conserva una clave Age privada fuera del repositorio:

```powershell
age-keygen -o "$HOME\credi-backup-key.txt"
age-keygen -y "$HOME\credi-backup-key.txt"
```

2. Ejecuta el script desde la raíz del repositorio y suministra únicamente el destinatario público:

```powershell
.\scripts\backup-supabase.ps1 -AgeRecipient "age1..." -OutputDirectory "D:\CrediBackups"
```

3. El script pedirá ambas URL PostgreSQL en entradas ocultas, generará los seis archivos SQL, verificará las sumas internas, empaquetará cada proyecto y cifrará cada archivo con Age. El directorio final conserva solo archivos cifrados y el manifiesto SHA-256 de los artefactos.

**Precaución:** la entrada de la URL se oculta en pantalla y no se escribe en el repositorio, pero Supabase CLI recibe la URL como argumento de proceso. Ejecuta el script solo en un ordenador privado y de confianza; no en un servidor compartido ni durante una sesión grabada. No pegues la URL en comandos guardados ni en Issues/PRs.

Para descifrar un artefacto con la clave privada custodiada por el propietario:

```powershell
age --decrypt --identity "$HOME\credi-backup-key.txt" --output ".\credi-production.zip" ".\credi-production-<fecha>.zip.age"
Expand-Archive -LiteralPath ".\credi-production.zip" -DestinationPath ".\credi-production" -Force
Get-Content ".\credi-production\SHA256SUMS"
Get-FileHash -Algorithm SHA256 ".\credi-production\roles.sql"
Get-FileHash -Algorithm SHA256 ".\credi-production\schema.sql"
Get-FileHash -Algorithm SHA256 ".\credi-production\data.sql"
```

Compara los hashes con las entradas del fichero `SHA256SUMS`; repite el procedimiento para Preview. No aceptes el respaldo hasta verificar los seis ficheros.

## Ejecutar los respaldos

1. Abrir Actions → **Credi Supabase Logical Backups**.
2. Elegir **Run workflow**.
3. Activar la casilla de confirmación.
4. Esperar que el job termine en `success`.
5. Descargar el artefacto `credi-supabase-encrypted-backups-<run_id>`.

El workflow genera para ambos proyectos:
- `roles.sql` mediante `supabase db dump --role-only`.
- `schema.sql` mediante `supabase db dump`.
- `data.sql` mediante `supabase db dump --data-only --use-copy`, excluyendo las tablas vectoriales gestionadas por Storage.
- `SHA256SUMS` y `BACKUP-MANIFEST.txt`.

Solo sube los archivos cifrados `.age` a GitHub Actions Artifacts; el runner elimina el material temporal sin cifrar. El artefacto expira a los 7 días: descárgalo y conserva una copia cifrada fuera de GitHub.

## Descifrar y verificar

Con la clave privada custodiada por el propietario:

```bash
age --decrypt -i credi-backup-key.txt -o credi-production.tar.gz credi-production-<run_id>.tar.gz.age
age --decrypt -i credi-backup-key.txt -o credi-preview.tar.gz credi-preview-<run_id>.tar.gz.age
mkdir production preview
tar -xzf credi-production.tar.gz -C production
tar -xzf credi-preview.tar.gz -C preview
(cd production && sha256sum --check SHA256SUMS)
(cd preview && sha256sum --check SHA256SUMS)
```

La aceptación del respaldo exige que existan los seis SQL files no vacíos, que las seis sumas verifiquen, que se conserve el manifiesto con ref/fecha/CLI y que se complete una restauración de ensayo en un entorno desechable compatible antes de usarlo como punto de recuperación.

## Qué NO cubre un dump SQL

Los bytes de los objetos de Supabase Storage no son archivos de base de datos. El dump SQL conserva metadatos cuando aplicable, pero no reemplaza una exportación separada de los objetos almacenados. Las configuraciones Auth, OAuth, SMTP, Edge Functions, secretos, domains/DNS y webhooks de proveedores también necesitan un inventario/exportación aparte. Las contraseñas de roles personalizados no se incluyen en el dump de roles.

## Prohibiciones mientras no haya respaldo aceptado

- No ejecutar `supabase db push`, `migration repair`, `apply_migration`, `db reset --linked` o SQL DDL en Producción ni Preview.
- No copiar las 31 migraciones exclusivas de Preview ni las 12 exclusivas de Producción de un proyecto al otro por lote.
- No eliminar tablas internas, particiones de Realtime ni el backup table de migraciones por inferencia.
- No cambiar estados de migraciones únicamente para hacer coincidir los contadores.
