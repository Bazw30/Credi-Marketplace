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
