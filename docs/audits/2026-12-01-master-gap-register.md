# Registro Maestro de Brechas CREDI Marketplace

**Fecha de corte:** 1 de diciembre de 2026  
**Repositorio:** `jhonbaza403/Credi-Marketplace-Afiliados-`  
**Rama auditada:** `audit/credi-master-gap-register-20261201`  
**Base:** `main` en `8260bb3492c54764b9d0d2ac82869309213a24ba`  
**Estado:** auditoría estática e inventario trazable; no certificación de producción.

## 1. Qué demuestra este registro

Este registro cubre el árbol completo de archivos del repositorio y clasifica las piezas de ejecución y gobierno: App Router, API Route Handlers, páginas, migraciones SQL, pruebas, componentes, funciones Supabase, librerías/servicios/configuración, workflows, scripts, documentación y demás archivos.

El generador es `scripts/generate-master-gap-register.mjs`, invocable con `npm run audit:master-register`. Extrae de cada manejador API:
- métodos HTTP declarados;
- tablas referenciadas mediante `.from(...)`;
- RPC invocadas mediante `.rpc(...)`;
- migraciones locales candidatas que definen esas tablas/RPC;
- señales estáticas de autenticación, roles/ownership, validación, rate limit, idempotencia y firma de webhooks;
- pruebas relacionadas por dominio, proveedor detectado en el texto y responsable técnico propuesto.

Del SQL extrae sentencias CREATE/ALTER TABLE, CREATE FUNCTION, CREATE POLICY y GRANT/REVOKE. No modifica la base de datos. El workflow `.github/workflows/credi-master-gap-register.yml` regenera el CSV/Markdown y publica el resultado como artefacto de CI.

**Importante:** una relación detectada estáticamente no demuestra que la autorización sea correcta, que una migración esté aplicada en los proyectos remotos o que un proveedor esté operativo. Los estados de este documento no se deben cambiar a CERTIFICADO hasta adjuntar evidencia real.

## 2. Inventario del repositorio

| Elemento | `main` antes de esta rama | Rama de auditoría |
|---|---:|---:|
| Archivos del árbol | 861 | 914 |
| Páginas App Router detectadas (incluye la página raíz) | 104 | 107 |
| API Route Handlers | 88 | 89 |
| Migraciones SQL locales | 248 | 267 |
| Archivos de pruebas detectados | 42 | 50 |
| Componentes UI | 75 | 76 |
| Workflows GitHub Actions | 9 | 11 |
| Funciones/archivos TypeScript bajo `supabase/functions` | 4 | 4 |

La rama contiene **107 archivos page.tsx**, 89 API handlers, 267 migraciones SQL con 267 prefijos únicos, 50 artefactos de prueba detectados, 76 componentes y 11 workflows. El árbol de GitHub se consultó sin truncamiento. El generador produce la relación a nivel de método, tablas, RPC y migraciones candidatas; el workflow la vuelve a generar desde el código fuente. Se recuperaron los 14 archivos de migración que faltaban en los catálogos remotos; cinco migraciones nuevas de esta rama todavía no están registradas en ninguno de los entornos.

## 3. Estados normalizados

| Estado | Significado |
|---|---|
| PRESENTE / NO CERTIFICADO | Hay código o UI, pero falta demostrar el journey real completo. |
| PARCIAL | Existe una parte del flujo; faltan estados, actores, integraciones o controles de negocio. |
| ESQUEMA LOCAL / REMOTO NO VERIFICADO | La migración está en Git; no prueba que Producción y Preview la hayan aplicado. |
| PENDIENTE DE INTEGRACIÓN | Hay contrato, registro o UI, pero falta el adaptador o proveedor real. |
| PENDIENTE DE CERTIFICACIÓN | Se necesita evidencia reproducible de pruebas y ejecución. |
| AUSENTE EN MAIN | No se encontró una implementación funcional en la rama principal auditada. |
| IMPLEMENTACIÓN INICIAL EN RAMA | Se añadió una primera pieza a esta rama; falta CI, revisión, PR, migración de prueba y E2E. |
| CERTIFICADO | Reservado para cuando exista evidencia de aceptación completa, no asignado por presencia de archivos. |

## 4. Registro maestro por módulo

La ruta API/UI indica dónde está el punto de entrada en el árbol auditado. Las tablas/RPC/migraciones exactas se detallan por archivo en `MASTER_GAP_REGISTER.csv` y se regeneran con el script; esta matriz no sustituye esa relación de objetos.

| Módulo | API / rutas principales | UI principal | Esquema / migraciones relacionadas | Integraciones y dependencias | Estado y brecha de aceptación |
|---|---|---|---|---|---|
| Identity & Access | `/api/security/passkey/sync`, `/api/security/profile-verification`, `/api/agents/identity` | `/login`, `/register`, `/verify`, `/security`, `/dashboard/profile` | `profiles`, roles, account-access, passkeys, PIN/contact; migraciones security hardening | Supabase Auth, SSR cookies, Next proxy | **PARCIAL.** Existen dos definiciones RBAC distintas (`src/config/permissions.ts` y `src/lib/auth/permissions.ts`) con vocabularios de roles diferentes. Certificar matriz única, protección de cada página/API, account suspension, owner/admin y pruebas de acceso cruzado. |
| Marketplace & Catalog | `/api/catalog`, `/api/products`, `/api/v1/catalog`, `/api/product-graph/[id]`, `/api/ai/product-publisher` | `/marketplace`, `/productos`, `/products`, `/products/create`, `/categorias`, `/search` | `products`, `stores`, business catalog, published catalog views, product graph | Supabase Postgres/Storage; IA configurada por entorno | **PARCIAL.** Validar alta/publicación/moderación/búsqueda/stock/variantes/media, dueño del catálogo, SEO y disponibilidad real desde dos cuentas y sin datos precargados. |
| Orders & Inventory | `/api/orders`, `/api/checkout`, `/api/inventory/forecast` | `/cart`, `/checkout`, `/orders`, `/inventario` | `orders`, `order_items`, inventory, idempotency, state machine, atomic commerce RPC | Supabase; checkout/payment provider | **PENDIENTE DE CERTIFICACIÓN.** Ejecutar compra completa, concurrencia, doble submit, cancelación, rollback, stock reservado/confirmado y devolución. |
| Payments, Wallet & Settlement | `/api/payments`, `/api/payments/orchestrator`, `/api/payments/webhook`, `/api/billing/*`, `/api/stripe/connect/*`, `/api/wallet` | `/checkout/payment`, `/pagos`, `/wallet`, `/pricing` | `payments`, payment orchestrations, webhook events, `wallet_accounts`, `wallet_ledger`, `wallet_journals`, `settlement_allocations` | Stripe, Stripe Connect, Coinbase Business, Supabase | **PENDIENTE DE CERTIFICACIÓN FINANCIERA.** El código y esquema no prueban checkout→webhook firmado→orden→asientos→comisión→liquidación→payout conciliado. Verificar balance transactions/payouts y reversos con cuentas sandbox separadas. |
| Affiliate Growth | `/api/affiliate` | `/affiliate`, `/affiliate-ai`, `/dashboard/affiliate`, `/dashboard/affiliate/links` | affiliates, affiliate product links/click RPC, commission ledger | Supabase; atribución propia de Credi | **PARCIAL EN MAIN.** La rama anterior PR #117 contiene eventos de referencia y analítica de ledger, pero sigue fuera de main y no debe mezclarse sin revisión. Certificar cookie/atribución, ventana, autoría, comisión, fraude y reverso. |
| B2B & Negotiation | `/api/b2b/*`, `/api/negotiations/*`, `/api/b2b/rfqs/*`, awards/quotes | `/b2b`, `/abastecimiento`, `/compras-mayoristas`, `/seller/b2b` | business RFQs, quotes, negotiations, awards, buyer access, B2B settlement | Supabase; pago y envío por confirmar | **PARCIAL.** Completar RFQ→cotización→selección→orden→cobro→entrega→recepción→disputa→liquidación, con comprador y proveedor distintos. |
| Credi LIVE & Chat | `/api/live`, `/api/live/stream`, `/api/live/chat`, `/api/live/products`, `/api/live/cloudflare-webhook`, chat media/turn | `/live`, `/chat`, `/videos`, `/catalogo-video` | chat rooms/messages/reactions/moderators, realtime publication, LIVE metadata/media | Cloudflare Stream en main; LiveKit no aparece integrado en main | **PARCIAL / ARQUITECTURA SIN CERRAR.** PR #94/#103/#114 tienen propuestas de transporte/LiveKit que se solapan. Elegir un único diseño, verificar emisión, playback HLS, webhooks, permisos de host/moderador, replay, chat/realtime y caída de proveedor. |
| Social & Marketing | `/api/social/publish`, `/api/marketing/campaigns/*`, `/api/commerce-events` | `/social`, `/historias`, `/marketing`, `/publish` | social feed/stories/reels, moderation fields, campaign/audience/metrics | Supabase; integraciones de redes/anuncios no certificadas | **PARCIAL.** La ruta de publicación registra borrador/moderación, no acredita publicación externa; campañas son borradores, no entrega publicitaria ni conversión conciliada. |
| CREDI INTELLIGENCE | `/api/ai`, `/api/ai/agent`, `/api/ai/assistant`, `/api/intelligence/overview`, `/api/automation/run`, `/api/risk/signal` | `/intelligence`, `/automation`, `/business-os`, `/analytics` | `credi_intelligence_modules`, events, decisions, ai sessions/entitlements/dedup | OpenAI, Gemini, Supabase; proveedores desde secrets | **PARCIAL.** Hay acciones/auditoría, pero no se certifica un orquestador durable con colas, retries, compensación y aprobaciones. El overview etiqueta como ingresos sumas de importes de acciones/auditoría y mezcla RFQ no acotados; no usar esos valores como contabilidad. `/api/risk/signal` es reputacional/operativo, no score crediticio. |
| CREDI-CREDIT AI | **Añadido en esta rama:** `/api/credi-credit/cases` | **Añadido en esta rama:** `/credi-credit` | **Añadido:** `credi_credit_cases`, `credi_credit_case_events`; migración `20261201130000_credi_credit_business_intake_human_review.sql` | Supabase Auth/Postgres; futuro prestamista/proveedor de datos no definido | **IMPLEMENTACIÓN INICIAL EN RAMA.** Intake de solicitud comercial, propietario de tienda verificada, autorización de contacto, rate limit, idempotencia, RLS de lectura propia y bitácora. No calcula score, no concede/deniega, no consulta buró ni banco y no desembolsa. Falta revisión humana separada, política por país, prestamista/licencia, protección de datos, proveedor autorizado, apelación y E2E. |
| CREDI-SUPPLY AI | B2B/catalog endpoints parciales; no hay adapter registry operativo en main | `/abastecimiento`, `/proveedores-verificados`, `/mercados-conectados` | `credi_supply_sources`; migración `20261027165845_credi_supply_sources_registry.sql` | Sin proveedor/API/feeds confirmados | **PENDIENTE DE INTEGRACIÓN.** El registro de fuentes protege credenciales y configuración; no sustituye adaptadores, acuerdos, sincronización, stock, precios, tracking de origen y cumplimiento. Adaptadores en PR #89 no integrados. |
| CREDI-CATALOG AI | `/api/ai/product-publisher`, `/api/commerce-studio/generate` | `/catalog`, `/commerce-studio`, `/catalogo-video` | products/catalog/publishing/media schemas | OpenAI/Gemini configurables; Supabase Storage | **PARCIAL.** Mejorador/generador de borradores presente; falta pipeline confiable de normalización, atributos, deduplicación, licencias, control humano, publicación, versionado y métricas de calidad. |
| CREDI-FLEX AI | `/api/credi-flex` | `/credi-flex` | `credi_flex_plans`; `20260912164027_credi_operational_modules_completion_20260912.sql` | No hay carrier adapter operativo; adapter figura pendiente | **PENDIENTE DE INTEGRACIÓN.** Una recomendación/plan no es cotización ni entrega real. Requiere transportistas, tarifas, zonas, tracking, SLA, cancelación y reconciliación. |
| CREDI-LOCKER | `/api/locker` | `/locker` | `credi_locker_requests`; migración de módulos operativos | Sin red física/partner/device API | **PENDIENTE DE INTEGRACIÓN.** Solicitud de casillero no demuestra asignación, apertura, código seguro, inventario físico, custodia, cadena de entrega ni telemetría. |
| CREDI-ESCROW | `/api/escrow` | `/escrow` | `credi_escrow_cases`, órdenes, wallet/settlement | Stripe/Connect o custodio legal no confirmado | **NO CERTIFICADO COMO CUSTODIA.** Un expediente y PATCH de estados no prueban fondos separados, custodia legal, liberación, reembolso ni conciliación. No ofertar como escrow real hasta integrar proveedor y validar jurisdicción. |
| Compliance & KYC/KYB | `/api/compliance/kyc`, `/api/compliance/kyb`, `/api/compliance/upload`, `/api/compliance/status`, `/api/admin/compliance` | `/account/verificacion`, `/dashboard/compliance`, `/admin/compliance` | kyc_cases, kyb_cases, kyc/kyb_documents, kyb_ubo, compliance_checks/reviews | Supabase Storage; provider externo no confirmado | **PARCIAL.** Intake y checks pendientes no son verificación. Faltan resultados firmados de identidad/liveness/registro/UBO/sanciones/PEP/AML, revisión y expiración con proveedor real y prueba de carga privada. |
| Taxation | Se inicializa desde órdenes/checkout/RPC; no se encontró un API REST dedicado de tax como único punto canónico | `/legal/sellers`, `/consumer-rights`, `/pagos` | tax engine schemas v1/v2/v3, merchants, tax transactions/lines, secure tax RPC | Supabase; fuente fiscal y asesoría por jurisdicción | **PENDIENTE DE CERTIFICACIÓN.** Probar reglas, país, B2B/B2C, VAT/IVA, moneda, redondeo, factura, nota de crédito, retenciones, OSS/IOSS si aplica y reverso. |
| Reputation & Trust | `/api/ratings`, `/api/risk/signal` | `/dashboard/reputation`, `/dashboard/profile` | transaction_ratings, reputation/profile signals | Supabase commerce events | **PARCIAL.** Validar que cada reseña deriva de compra elegible, un voto por orden, protección contra colusión, apelación y aislamiento por tienda. No reutilizar reputación como score crediticio. |
| Developer Platform | `/api/developer/apps`, `/api/developer/oauth/*`, `/api/developer/usage`, `/api/developer/webhooks`, `/api/v1/openapi` | `/developer`, `/apps` | developer apps/keys, OAuth PKCE, webhook/rate-limit tables | Supabase; OAuth clients externos | **PARCIAL.** Certificar registro/revocación de app, scopes, secrets, rotación, cuotas, firma de webhook, retries, replay, rotación de token y uso facturable. |
| Jobs & Services | No se encontró un conjunto de API de ciclo laboral completo en main | `/jobs`, `/jobs/create`, `/services`, `/servicios` | `credi_professional_jobs_and_profiles` y perfil profesional | Supabase | **PARCIAL / RUTAS NO CERTIFICADAS.** Crear y postular no equivale a contratación; completar moderación, mensajería, oferta, aceptación, pagos, disputa y reputación. Extensiones en PR #99 no integradas. |
| Notifications & Support | No existe un API handler de notificaciones unificado identificado en el inventario | `/soporte`, `/admin/quality` | notifications/context/operation events; support quality schema | Email/SMS/push providers no verificados; Twilio credentials documentadas, envío E2E no demostrado | **PARCIAL.** Centro de calidad declara que tickets/métricas no están conectados a tablas operativas. Completar ticket lifecycle, asignación, SLA, escalado, resolución, satisfacción y dispatch multicanal. |
| Observability & Security | `/api/health`, `/api/operations/[operation_id]`, security/account routes | `/security`, `/security/operations`, `/admin/quality`, `/analytics` | operation_events, operation timeline, audit_logs, api_rate_limits | GitHub checks, Vercel, Supabase logs | **PARCIAL.** El health endpoint trata algunas capacidades como configuradas por existencia de env vars; eso no prueba Storage, mensajería, media ni notificaciones. El escáner API es heurístico; no prueba ownership/RLS/ACL. |
| Platform / Shared | App Router, config, middleware/proxy, legal, navigation, env scripts | home, legal, pricing, account, public navigation | core schema, audit, security baselines, indexes, platform config | Next.js 16.4.3, React 19.2.8, TypeScript, Supabase SSR, Vercel | **PENDIENTE DE GOBIERNO.** Corregir docs con versiones antiguas; revisar todas las rutas del menú y dead ends; alinear environments, permissions, route registry, CI gates y despliegue. |

## 5. Integraciones: contrato vs conexión real

| Integración | Presencia en código/configuración | Evidencia que aún se exige |
|---|---|---|
| Supabase Auth/Postgres | Cliente SSR, admin client, migraciones y RLS | Comparación de esquema, roles, RLS, RPC/ACL y E2E con dos cuentas por entorno |
| Supabase Storage | Funciones y políticas de media/KYC | Buckets existentes, privacidad, MIME/size, signed URLs, permisos por dueño y carga/descarga real |
| Supabase Realtime | Publicaciones y políticas para chat/LIVE | Suscripciones reales, auth channel, reconnect, entrega, límites y dos usuarios |
| Stripe Payments/Connect/Billing | SDK/rutas/checkout/webhooks | Webhook firmado, idempotencia, test mode real, eventos duplicados, refund, payout, settlement y balance transaction reconciliation |
| Coinbase Business | Endpoint de webhook/config | Sandbox firmado, confirmación, idempotencia, refunds y conciliación; no habilitar sin aprobación de alcance |
| Cloudflare Stream | Código y variables de Stream | Ingest, playback, webhook firmado, estado, replay, errores y recuperación |
| LiveKit | **No integrado en main** | Resolver PRs superpuestos, implementar un solo adaptador y certificar publisher/subscriber/tokens/webhooks |
| OpenAI / Gemini | SDK y rutas de IA | Entitlements, fallback, límites, privacidad, timeouts, evaluación y trazabilidad por modelo |
| Twilio | Variables de entorno | No se acredita pipeline de envío, callback, status delivery, idempotencia y consentimiento |
| KYC/KYB provider | Esquema para almacenar checks/case IDs | Contrato y credenciales del proveedor, evidencias firmadas y pruebas de verificación |
| Carrier / Locker providers | No se encuentran adaptadores productivos | Contratos de partner, zonas, tarifas, tracking, asignación y eventos físicos |
| Credit bureau / data sources | Ausentes | Definir prestamista, base jurídica, jurisdicción, proveedor licenciado, calidad/procedencia y mecanismos de corrección |

## 6. Privacidad de IP — brecha encontrada y corrección en esta rama

La auditoría localizó dos vías por las que una IP sin procesar podía acabar persistida:
1. La migración histórica `016_audit.sql` crea `public.audit_logs.ip_address inet` y el argumento `p_ip_address` de `public.write_audit_log`.
2. Algunos handlers incorporaban `getRequestIp(request)` directamente en la clave enviada a `consume_api_rate_limit`, que almacena esa clave en `public.api_rate_limits.key`. El endpoint de afiliados la utilizaba también en un rate limiter en memoria.

Correcciones propuestas en esta rama:
- `src/lib/security/ip-fingerprint.ts` lee la IP solo en memoria y entrega una huella HMAC-SHA256 versionada; el HMAC utiliza `CREDI_RATE_LIMIT_HMAC_SECRET` o, en su defecto, una clave Supabase server-only.
- `src/lib/security/auth.ts` conserva el nombre histórico `getRequestIp` como alias temporal, pero ahora devuelve solo la huella HMAC.
- `/api/affiliate` también utiliza la huella HMAC.
- `src/lib/security/audit.ts` antes intentaba insertar columnas que no existen en `016_audit.sql` y utilizaba un cliente sujeto al bloqueo RLS de escrituras; ahora escribe con el cliente administrativo server-only y mapea `actor_user_id/resource_type/resource_id` correctamente.
- `20261201140000_remove_raw_ip_from_audit_and_rate_limits.sql` elimina la columna y el parámetro RPC heredados; elimina los buckets antiguos de `api_rate_limits` porque podían contener claves IP antiguas.
- `tests/unit/ip-rate-limit-fingerprint.test.ts` y `supabase/tests/014_privacy_no_raw_ip.sql` añaden verificaciones.

**Límite de estado:** la migración está solo en esta rama y no se ha aplicado. Su aplicación elimina los valores históricos de `audit_logs.ip_address` y reinicia los contadores de rate limit; requiere los respaldos verificables exigidos para cualquier migración. No se debe afirmar que Producción ya está libre de esos valores hasta comprobar la migración y el catálogo remoto. Los registros de infraestructura del proveedor de hosting/CDN tienen políticas separadas y deben revisarse por separado.

## 6.1 Vulnerabilidad crítica en dependencia — corrección en la rama

El CI de esta rama detectó `cross-spawn@7.0.6`, afectado por GHSA-ghv9-86vm-4v8m (CVE-2026-137199), una vulnerabilidad de inyección de comandos en Windows bajo condiciones de ejecución de archivos batch. La versión corregida indicada por el aviso oficial es `7.1.0`.

Corrección propuesta:
- Se añadió `overrides.cross-spawn = 7.1.0` a `package.json`.
- Se cambió el nodo correspondiente de `package-lock.json` a 7.1.0, con URL y SHA-512 de integridad del paquete.
- La corrección solo se considerará verificada cuando CI confirme `npm ci`, el árbol resuelto y el escaneo de seguridad en el commit actualizado. No se debe declarar resuelto por el cambio del manifiesto únicamente.

Referencia primaria: [GitHub Advisory GHSA-ghv9-86vm-4v8m](https://github.com/advisories/GHSA-ghv9-86vm-4v8m).

## 7. CREDI-CREDIT AI: alcance de la primera implementación

La tabla `credi_intelligence_modules` registraba `CREDI-CREDIT-AI` como módulo, pero esa fila no era un motor crediticio. La ruta `/api/risk/signal` tampoco era un motor de crédito; su semántica es reputación y operación.

Esta rama agrega un primer flujo de **solicitud comercial**:
- requiere una cuenta autenticada propietaria de una tienda activa y verificada;
- recibe finalidad, importe en formato decimal, moneda, país, versión de autorización e idempotency key;
- exige autorización explícita de contacto;
- limita frecuencia por usuario y huella IP HMAC;
- inserta con cliente administrativo solo después de comprobar autenticación, consentimiento y propiedad;
- deja al solicitante leer únicamente sus expedientes; no tiene permisos de escritura/actualización directa;
- registra eventos mediante trigger interno;
- no guarda IP, datos bancarios, tarjetas, score ni decisión.

No se puede llamar "AI credit scoring", "aprobación instantánea" o "financiación integrada". Para llegar a un producto crediticio faltan, como mínimo:
1. países y segmentos de prestatario; producto comercial exacto; quién es el prestamista y quién asume el riesgo;
2. revisión legal y regulatoria por jurisdicción, licencia, originación, servicing, publicidad, tasas, cobro y salvaguarda de fondos;
3. privacidad, base jurídica, minimización, retención, DPIA si aplica, derechos de acceso/corrección/impugnación y contrato de datos;
4. proveedor autorizado de información, calidad y procedencia de los datos;
5. flujo de analista humano, segregación de funciones, doble control, motivos, revisión, appeals y auditoría;
6. política de riesgo aprobada y validación independiente de cualquier modelo;
7. pruebas de impacto/discriminación y supervisión humana cuando el modelo opere en ámbito regulado;
8. desembolso, cobro, morosidad, restructuración y conciliación financiera, solo después de definir el prestamista y aprobar la arquitectura.

En la UE, el artículo 22 del RGPD regula determinadas decisiones basadas únicamente en tratamiento automatizado con efectos jurídicos o significativamente similares. El Anexo III del Reglamento de IA incluye la evaluación de solvencia de personas físicas dentro de los sistemas de alto riesgo; la aplicabilidad precisa depende del sistema y del caso de uso. Fuentes oficiales: [RGPD — EUR-Lex](https://eur-lex.europa.eu/eli/reg/2016/679/oj), [Reglamento de IA (UE) 2024/1689 — EUR-Lex](https://eur-lex.europa.eu/eli/reg/2024/1689/oj), [EBA — Guidelines on loan origination and monitoring](https://www.eba.europa.eu/regulation-and-policy/credit-risk/guidelines-on-loan-origination-and-monitoring).

## 8. Base de datos: no tocar hasta resolver divergencia y respaldos

La comprobación remota anterior reportó:
- Producción: 231 versiones de migración registradas.
- Preview: 250 versiones registradas.
- 12 versiones solo en Producción y 31 solo en Preview.
- 43 identificadores divergentes en conjunto; no copiar migraciones de un entorno al otro por lotes.
- Producción tenía 2 perfiles y 0 tiendas/productos/afiliados/órdenes/entradas del ledger en la instantánea consultada; Preview tenía 0 en esas tablas.
- La revisión de seguridad no reportó hallazgos críticos; aun así había funciones SECURITY DEFINER que requerían revisión individual.
- No se generaron `roles.sql`, `schema.sql` ni `data.sql` completos y verificables.

**Gate obligatorio:** no aplicar las migraciones de afiliados, credit intake, privacidad, ni cualquier otra migración hasta disponer de los tres respaldos completos y verificables de ambos entornos, revisar el diff de esquema/roles/funciones/RLS y acordar un plan de rollback. Los recuentos anteriores deben revalidarse antes de ejecutar.

## 9. Pruebas y evidencia de aceptación

La existencia de `tests/e2e/production-journey.spec.ts` no acredita el viaje completo: el test hace `skip` si faltan `PLAYWRIGHT_BASE_URL`, `E2E_STORAGE_STATE_PATH`, `E2E_OPERATION_ID` o `E2E_LIVE_ROOM_ID`. El test de conectores también depende de configuración externa. CI debe contar skips como brechas, no como certificación.

El script `scripts/audit-api-security.mjs` utiliza señales regex (auth, role, zod, rate limit, idempotency, webhook). Sirve como triage, no como prueba de autorización correcta. Los criterios de aceptación mínimos por API son:
- usuario autenticado/anon según contrato;
- dos identidades y dos negocios para verificar aislamiento;
- lectura/escritura del recurso propio y denegación del ajeno;
- validación, rate limit, idempotencia y replay;
- RLS/ACL efectiva y permisos RPC;
- webhook con firma inválida, duplicado, orden incorrecto y retry;
- prueba de fallo/rollback y reconciliación cuando exista dinero;
- logs con request/operation IDs sin PII innecesaria;
- ninguna prueba crítica saltada.

## 10. Prioridad de cierre y responsables

| Prioridad | Trabajo | Responsable propuesto | Salida verificable |
|---|---|---|---|
| P0 | Respaldos roles/schema/data de Producción y Preview; matriz de divergencia | DBA/Supabase owner | Tres archivos por proyecto, checksums, restore test y diff aprobado |
| P0 | Privacidad de IP y retención; HMAC config | Security/SRE + DBA | HMAC secret cargado, migración de privacidad en staging, auditoría de columnas/keys |
| P0 | Pagos, ledger y conciliación de Stripe | Finance/Payments + Security | Sandbox E2E completo, idempotencia, reversos y conciliación |
| P1 | Unificar RBAC y asegurar todas las rutas | Security owner | Matriz única de roles/capacidades, API negative tests y RLS tests |
| P1 | Cerrar Credi LIVE arquitectura | Media owner | Una estrategia LiveKit/Stream aprobada, tokens/webhook/playback/replay/chat comprobados |
| P1 | Credi Credit intake + human review | Credit product + Compliance + Legal | Migración limpia, CI verde, revisión legal y E2E dos usuarios |
| P1 | Corregir métricas ejecutivas | Data/Finance owner | Revenue, GMV, AOV y RFQ basados en entidades fuente y alcance por tenant |
| P2 | Supply, Flex y Locker adapters | Procurement/Logistics owners | Sandbox/API contracts con proveedor, tracking, retries y E2E |
| P2 | KYC/KYB provider y soporte | Compliance + Customer Operations | Resultados de proveedor, expediente, ticket SLA/resolución |
| P2 | Tax, jobs, reputation y Developer Platform | Cada domain owner | Matriz country-by-country / lifecycle E2E / scopes / abuse tests |
| P3 | Native mobile (solo si se confirma como producto) | Product + Mobile owner | Decisión explícita entre PWA y apps nativas; no llamar app nativa a la PWA |

## 11. Qué queda demostrado y qué no

**Demostrado por inspección estática:** rutas, páginas, handlers, componentes, archivos SQL/tests, nombres de tablas/RPC detectados en código, presencia de SDK/config y brechas explícitas de ciertos endpoints/páginas.

**No demostrado todavía:** que cada migración esté aplicada igual en Producción/Preview; que todos los permisos RLS sean correctos; que cada ruta pase; que los proveedores estén conectados; que existan productos y órdenes reales; que pagos, LIVE, KYC, escrow, logística o crédito funcionen end-to-end; que una compilación y suite completa hayan pasado en esta rama.

**Regla de cierre:** ningún módulo cambia a CERTIFICADO solo porque tiene página, endpoint, tabla, migración o test. Requiere evidencias enlazadas al commit, entorno, ejecución, resultados positivos y negativos, y responsable que acepta el módulo.


## Documentación adicional de reconciliación y seguridad

- Matriz de divergencia: `docs/audits/SUPABASE_MIGRATION_DRIFT_2026-12-01.csv` (267 versiones locales, 262 remotas, 5 solo en esta rama).
- Reconciliación de historial, esquema público y Storage: `docs/operations/SUPABASE_MIGRATION_RECONCILIATION.md`.
- Matriz de funciones SECURITY DEFINER y permisos efectivos: `docs/audits/SUPABASE_SECURITY_DEFINER_RPC_2026-12-01.csv`.
- Revisión manual de funciones privilegiadas: `docs/operations/SUPABASE_SECURITY_DEFINER_REVIEW.md`.
- Procedimiento de backup y restore: `docs/operations/SUPABASE_BACKUP_AND_DRIFT_RUNBOOK.md`.
