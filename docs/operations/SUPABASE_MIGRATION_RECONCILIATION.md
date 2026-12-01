# Reconciliación documental de historial Supabase CREDI

Fecha de lectura remota: 1 de diciembre de 2026  
Producción: `fusnmvmveqdzmzohhlzm`  
Preview: `yjxybhpubxhblfyfzlmk`  
Rama: `audit/credi-master-gap-register-20261201`

## Estado del historial tras recuperación de archivos

| Indicador | Resultado |
|---|---:|
| Migraciones registradas en Producción | 231 |
| Migraciones registradas en Preview | 250 |
| Versiones compartidas | 219 |
| Versiones exclusivas de Producción | 12 |
| Versiones exclusivas de Preview | 31 |
| Identificadores divergentes | 43 |
| Archivos SQL locales | 267 |
| Prefijos locales únicos | 267 |
| Identificadores remotos sin archivo local | 0 |
| Archivos locales sin versión remota | 3 |

Se recuperaron de los historiales remotos 6 archivos ausentes de Producción y 8 de Preview. Todos conservan el identificador original y el nombre de la migración. No se ejecutó el SQL recuperado.

Archivos de Producción recuperados:
- `20261126224654_align_client_table_privileges.sql`
- `20261126225508_align_social_advertising_rls_contract.sql`
- `20261126225519_fix_wallet_refund_rpc_security_parity.sql`
- `20261126225548_align_checkout_legacy_rpc.sql`
- `20261126225559_fix_kyc_private_storage_contract.sql`
- `20261126225706_fix_kyc_case_variable_ambiguity.sql`

Archivos de Preview recuperados:
- `20261126224643_align_client_table_privileges.sql`
- `20261126224746_provision_compliance_and_marketplace_storage_buckets.sql`
- `20261126225456_align_social_advertising_rls_contract.sql`
- `20261126225518_fix_wallet_refund_rpc_security_parity.sql`
- `20261126225547_align_checkout_legacy_rpc.sql`
- `20261126225557_fix_kyc_private_storage_contract.sql`
- `20261126225704_fix_kyc_case_variable_ambiguity.sql`
- `20261130123250_credi_spatial_assets.sql`

## Clasificación por contenido

| Dominio de cambio | Producción | Preview | Resultado de comparación |
|---|---|---|---|
| Privilegios de tablas cliente | 20261126224654 | 20261126224643 | Mismo objetivo y predicados de control; SQL presenta formato/espaciado distinto. Mantener ambos identificadores hasta un replay de prueba. |
| RLS de anuncios/feed/reels/stories | 20261126225508 | 20261126225456 | Hash SQL idéntico. Mismo contenido con versiones diferentes. |
| Seguridad RPC de reembolso Wallet | 20261126225519 | 20261126225518 | Hash SQL idéntico. Mismo contenido con versiones diferentes. |
| RPC checkout legacy | 20261126225548 | 20261126225547 | Hash SQL idéntico. Mismo contenido con versiones diferentes. |
| Contrato de almacenamiento KYC | 20261126225559 | 20261126225557 | Hash SQL idéntico. Mismo contenido con versiones diferentes. |
| Ambigüedad de variable KYC | 20261126225706 | 20261126225704 | Hash SQL idéntico. Mismo contenido con versiones diferentes. |
| Buckets de compliance/marketplace | — | 20261126224746 | Migración exclusiva de Preview. Requiere comprobar buckets y políticas de Storage efectivas. |
| Assets espaciales de producto | — | 20261130123250 | Migración exclusiva de Preview. Requiere certificar tabla, RLS, índices y bucket product-spatial. |

## Versiones exclusivas que ya tenían archivo local

No todas las 43 versiones exclusivas estaban ausentes del repositorio. Los archivos que ya existían permanecen en el árbol y se relacionan en el CSV. Los 14 recuperados arriba completan las referencias de archivos para todas las versiones remotas.

## Tres migraciones nuevas de esta rama

- `20261201130000_credi_credit_business_intake_human_review.sql`
- `20261201140000_remove_raw_ip_from_audit_and_rate_limits.sql`
- `20261201150000_credi_spatial_assets_anon_acl_hardening.sql`
- `20261201160000_credi_kyc_reject_null_payloads.sql`
- `20261201170000_credi_privileged_rpc_input_and_abuse_hardening.sql`

Las cinco son locales y no están registradas en ninguno de los dos proyectos. La migración espacial es condicional y no hace nada cuando la tabla `product_spatial_assets` no existe. La migración de hardening RPC también opera de forma condicional sobre funciones que hoy solo aparecen en Preview. No se deben aplicar hasta tener respaldos completos y restore test aprobados.


## Diferencias de esquema y Storage verificadas en lectura remota

Una comparación de los catálogos públicos encontró 165 tablas públicas en Producción y 166 en Preview. Las 165 tablas comunes presentan los mismos nombres de columnas en el inventario consultado; la única tabla adicional es `public.product_spatial_assets` en Preview.

| Objeto | Producción | Preview | Implicación |
|---|---|---|---|
| `public.product_spatial_assets` | No existe | Existe, 16 columnas, RLS activo, 4 políticas | Feature espacial solo en Preview; no hay código de producto integrado en `main` que cierre su uso. |
| Bucket `product-spatial` | Ausente | Presente, público, 50 MiB | Los objetos públicos pueden descargarse por URL pública fuera de las políticas de lectura SQL; validar que no se suban modelos/fuentes no aprobados. |
| Bucket `kyb-documents` | Presente, privado, 10 MiB | Presente, privado, 10 MiB | El bucket existe en ambos, pero la búsqueda del historial de Producción no encuentra una migración que contenga su identificador; tratarlo como posible configuración manual/no versionada hasta identificar su origen. |
| Bucket `kyc-documents` | Presente, privado, 10 MiB | Presente, privado, 10 MiB | Configuración visible equivalente. |
| Bucket `marketplace-media` | Presente, público, 500 MiB | Presente, público, 500 MiB | Configuración visible equivalente. |

El esquema de `product_spatial_assets` en Preview tiene políticas de lectura para anon/authenticated (dueño o producto activo con estado succeeded) y políticas de inserción/actualización/eliminación para authenticated y propietario del negocio. La tabla aparece con RLS habilitado, pero el catálogo de privilegios también muestra DML concedido a `anon`; la ausencia de políticas de escritura para anon bloquea las filas hoy, pero el permiso es innecesario. Esta rama añade `20261201150000_credi_spatial_assets_anon_acl_hardening.sql` y `supabase/tests/015_credi_spatial_assets_acl.sql` para revocar permisos de escritura a anon/PUBLIC. No se han aplicado.

**Riesgo aún no resuelto:** el bucket `product-spatial` es público y las políticas de `storage.objects` inspeccionadas solo limitan las operaciones de usuarios autenticados a carpetas propias. La lectura pública de un bucket puede eludir la visibilidad de la fila en `product_spatial_assets`; antes de habilitar o promover este módulo hay que decidir si los assets deben ser públicos solo tras moderación/publicación, o si el bucket debe ser privado con URLs firmadas. No cambiar el bucket sin revisar el visor y las rutas de publicación.

## Qué se ha resuelto y qué sigue pendiente

**Resuelto a nivel de artefactos:** faltaban 14 archivos de migraciones remotas; ahora los archivos están reconstruidos desde `supabase_migrations.schema_migrations.statements`. El CSV `SUPABASE_MIGRATION_DRIFT_2026-12-01.csv` se actualizó con presencia remota/local por versión. La cobertura de archivos remotos es 262/262. Se verificaron también los catálogos de tablas públicas y buckets de Storage.

**No resuelto:** los historiales remotos siguen diferentes (12/31 exclusivas); cinco pares tienen SQL idéntico bajo versiones distintas y el par de privilegios tiene el mismo contrato con distinta presentación textual; Preview conserva el esquema/bucket spatial. El origen de `kyb-documents` en Producción no se encuentra en el historial consultado. Falta comparar funciones/RPC, vistas, triggers, RLS/ACL completas y datos; además falta replay desde cero de los 265 archivos en una base desechable y revisión de dependencias.

## Gate obligatorio

No ejecutar `db push`, `apply_migration`, `merge_branch`, reset ni promoción automática. Antes:
1. crear y verificar seis dumps SQL (roles/schema/data para cada proyecto);
2. cubrir Auth y Storage administrados y objetos externos con procedimiento separado;
3. restaurar ambos respaldos en entornos aislados;
4. ejecutar replay limpio de migraciones locales y probar los seis pares con versiones distintas;
5. reconciliar el esquema/RLS/RPC/ACL contra los dos proyectos;
6. preparar plan de corte, rollback y aprobación de DBA/propietario.

El resultado es una **reconstrucción del historial local y una clasificación de divergencia**; todavía no significa que Producción y Preview tengan el mismo esquema, ni que ambos entornos estén certificados.
