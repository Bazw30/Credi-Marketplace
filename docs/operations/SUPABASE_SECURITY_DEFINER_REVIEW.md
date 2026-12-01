# Matriz SECURITY DEFINER pública — CREDI

Fecha: 1 de diciembre de 2026  
Producción: fusnmvmveqdzmzohhlzm  
Preview: yjxybhpubxhblfyfzlmk

## Resultado del catálogo

| Indicador | Producción | Preview |
|---|---:|---:|
| Funciones públicas SECURITY DEFINER con EXECUTE efectivo para authenticated | 6 | 19 |
| Anon con EXECUTE en ese conjunto | 0 | 0 |
| Service role con EXECUTE | 6 | 19 |

El CSV enumera las 19 firmas únicas, presencia en cada proyecto, configuración search_path, permisos efectivos anon/service_role y hash de definición. El linter de Supabase cuenta 6 en Producción y 19 en Preview, consistente con esta lectura.

## Diferencia entre proyectos

**Solo Preview (13 funciones):**
- `public.accept_negotiation(p_negotiation_id uuid, p_offer_id uuid)`
- `public.create_b2b_award(p_rfq_id uuid, p_quote_id uuid, p_buyer_id uuid, p_negotiation_id uuid)`
- `public.create_credichat_direct_conversation(p_target_user_id uuid, p_product_id uuid, p_order_id uuid, p_store_id uuid, p_b2b_product_id uuid, p_title text, p_metadata jsonb)`
- `public.credichat_mark_call_seen(p_call_id uuid)`
- `public.credichat_member_profile_ids(p_conversation_ids uuid[])`
- `public.credichat_record_call_status(p_call_id uuid, p_status text, p_reason text)`
- `public.ensure_my_credi_pin()`
- `public.get_credi_contact(p_identifier text)`
- `public.get_credi_contact_by_pin(p_credi_pin text)`
- `public.get_credi_operation_timeline(p_operation_id uuid)`
- `public.get_transaction_rating_targets(p_order_id uuid)`
- `public.set_my_credi_phone(p_phone text)`
- `public.wallet_transfer(p_to_user_id uuid, p_amount numeric, p_currency text, p_idempotency_key text)`

**Solo Producción (0 funciones):**
- Ninguna en el conjunto autenticado.

## Controles observados y alcance

- En las funciones públicas SECURITY DEFINER ejecutables por authenticated no se detectó EXECUTE anónimo.
- Las funciones añadidas en Preview representan contratos adicionales de chat, contactos/PIN, llamadas, B2B y transferencias; no asumir que sean innecesarias sin revisar consumidores, código y seguridad del cuerpo.
- Varias configuraciones muestran search_path vacío; otras funciones no accesibles a authenticated conservan search_path=public. La configuración por sí sola no certifica que las referencias del cuerpo sean seguras.
- Cada función debe revisarse por identidad de invocador (`auth.uid()`), ownership de todos los recursos, escalada de privilegios, validación de entradas, rate-limit, idempotencia, exposición de PII, atomicidad y pruebas negativas.
- No hacer REVOKE masivo: algunas funciones son públicas deliberadamente como wrappers y deben mantener compatibilidad mientras la autorización interna sea correcta.
- `wallet_refund_order` se revisó previamente como wrapper hacia `private.wallet_refund_order`; el helper privado valida auth/rol, límites, journal e idempotencia y no es ejecutable por anon/authenticated. El wrapper está en ambos proyectos con hash y ACL equivalentes, y sigue sujeto a pruebas E2E financieras.


## Revisión manual de cuerpos SQL (lectura remota)

Se inspeccionaron los cuerpos de las firmas de mayor impacto y sus llamadas internas.

| Función | Controles encontrados | Brecha/aceptación |
|---|---|---|
| `wallet_transfer` (Preview) | `auth.uid()` como remitente; rate limit 20/min; moneda ISO; bloquea autocuenta; idempotencia con advisory lock; bloquea ambas cuentas en orden determinista; cuentas activas y saldo disponible; doble asiento debit/credit | Se detectó que `p_amount = NULL` podía atravesar la condición de importe por lógica ternaria SQL. Nueva migración `20261201170000` añade rechazo explícito a NULL y test SQL. No aplicada; falta carrera concurrente, doble replay y reconciliación de ledger. |
| `accept_negotiation` (Preview) | exige buyer o seller participante; rate limit; bloquea negociación/offer; quien propone no puede aceptar su propia oferta; estado/moneda/importe validados | Falta journey con compradores y proveedores distintos, transición concurrente y creación posterior de orden. |
| `create_b2b_award` (Preview) | `p_buyer_id = auth.uid()`; rate limit; RFQ propio y abierto; cotización pertenece al RFQ; negociación buyer/seller y estado aceptado; evita premios conflictivos; replay devuelve award existente | Falta E2E RFQ→award→order→payment→delivery. |
| `create_credichat_direct_conversation` (Preview) | auth; rate limit 30/min; target activo; contexto store/product/order sujeto a participación; tamaño de metadata limitado; clave directa única | Se detectó que `p_b2b_product_id` no se validaba contra `supplier_id` de los participantes. Nueva migración `20261201170000` añade comprobación de propiedad y test. No aplicada. |
| `create_credichat_group_conversation` (Preview) | auth; título 2–120; 2–24 invitaciones; usuarios reales; creador único admin y los demás entran tras aceptar invitación | No tenía rate limit propio. Nueva migración añade 5 creaciones/hora por usuario; validar además límites del API/UI. |
| `invite_credichat_group_member` (Preview) | solo creador/admin; grupo válido; usuario destino existente; evita auto-invite/miembro; máximo 24 invitaciones y clave única | No tenía rate limit propio. Nueva migración añade 20 invitaciones/hora por usuario. |
| `respond_credichat_group_invitation` / `list_my_credichat_group_invitations` | respuesta solo del invitee, expiración, inviter conserva rol admin y solo aceptación crea membresía; listado solo invitaciones propias pendientes/no vencidas, máximo 100 | Requiere pruebas con dos identidades, expiración y aceptación/rechazo simultáneo. |
| `credichat_record_call_status` / `credichat_mark_call_seen` | solo participante de la llamada; valida estados; bloquea transición terminal; actualización de seen solo en su fila | Falta probar que otro usuario no puede alterar llamada o presencia ajena. |
| `credichat_member_profile_ids` | máximo 100 IDs; exige autenticación y pertenencia a cada conversación | Validar que el conjunto devuelto no revela miembros de conversaciones ajenas. |
| `get_credi_contact` / `get_credi_contact_by_pin` | auth; límites de longitud; rate limit por UID; normaliza phone; retorna solo ID/nombre/avatar/rol/active/store name/verified, no número telefónico | Falta prueba de enumeración con dos cuentas y volumen, respuesta indistinguible para PIN inexistente y política de exposición de perfiles. |
| `get_credi_operation_timeline` | auth y control de `platform_owner OR role='admin'` antes de devolver eventos de órdenes, pagos, comisiones, wallet y settlement | Revisar el origen confiable de role/platform_owner y pruebas de denegación para usuario común; contenido altamente sensible. |
| `get_transaction_rating_targets` | solo órdenes entregadas, buyer o seller real, contraparte de esa orden y marca de reseña existente | Falta probar order spoofing, seller multi-store y reseña duplicada en dos identidades. |
| `ensure_my_credi_pin` / `set_my_credi_phone` | actúan solo sobre `auth.uid()`; el PIN genera/reutiliza valor único; teléfono normalizado y control de duplicado | Validar carrera concurrente, cambio de número y prueba de privacidad/enumeración. |
| `submit_kyc_identity` wrapper + helper privado | helper requiere auth; rate limit 3/h; país/tipo/número; cinco tipos de archivo exactos; verifica bucket, propiedad, no borrado, MIME, PDF permitido solo para tipos documentales, tamaño hasta 10MiB y coincidencia de MIME/tamaño cliente; el helper privado no es ejecutable por authenticated/anon | Se encontró una condición ternaria: NULL en `p_documents` o `p_document_type` podía no entrar al `IF` de rechazo. Nueva migración `20261201160000` usa `IS DISTINCT FROM` y guarda NULL explícita, con test de ACL/definición. No aplicada. Falta prueba real de uploads Storage y proveedor KYC; esto registra intake, no verificación legal de identidad. |

### Correcciones locales preparadas (no aplicadas)

- `20261201160000_credi_kyc_reject_null_payloads.sql` y `supabase/tests/016_credi_kyc_null_payload_guards.sql`.
- `20261201170000_credi_privileged_rpc_input_and_abuse_hardening.sql` y `supabase/tests/017_credi_privileged_rpc_hardening.sql`.
- `20261201150000_credi_spatial_assets_anon_acl_hardening.sql` y `supabase/tests/015_credi_spatial_assets_acl.sql`.

Estos cambios son pruebas y migraciones de código en rama; no demuestran que los proyectos remotos estén corregidos. Deben pasar replay limpio, test SQL y E2E negativo antes de aplicar tras backup/restore.

## Aceptación

La matriz es evidencia de catálogo y ACL, no una revisión completa de todos los cuerpos. Para cerrar la puerta:
1. revisar cada fila y su cuerpo SQL en los dos proyectos;
2. comparar con el archivo local de migración que la define;
3. confirmar que cada consumidor HTTP está autenticado y autorizado;
4. ejecutar tests positivos/negativos con dos usuarios y dos negocios;
5. correr advisors Supabase y guardar resultado;
6. preparar migración correctiva solo tras backup/restore test.

No se ejecutó ningún cambio remoto.
