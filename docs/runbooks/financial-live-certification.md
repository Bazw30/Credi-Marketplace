# Credi Marketplace — plan de certificación financiera y LIVE

**Estado al 1 de diciembre de 2026:** NO CERTIFICADO en sandbox ni en producción.  
**Rama de trabajo:** `audit/credi-master-gap-register-20261201`  
**PR:** #118 (borrador).  
**Regla:** ningún recorrido se considera operativo por tener una página, handler, SDK, tabla, RPC o configuración.

Este documento define las pruebas, las condiciones de entrada y la evidencia que debe adjuntarse antes de declarar integrados los sistemas financieros o LIVE. No ejecuta operaciones monetarias ni crea datos en los proyectos remotos.

## 1. Bloqueos de entrada

No comenzar una certificación end-to-end hasta cumplir todos estos puntos:

1. Obtener y aceptar los respaldos lógicos de Producción y Preview: `roles.sql`, `schema.sql`, `data.sql` de ambos proyectos; verificar SHA-256 y completar un restore rehearsal en una base desechable compatible con PostgreSQL 17.
2. Recuperar las 14 versiones de migraciones remotas sin archivo SQL local y revisar las 43 versiones divergentes. No usar `migration repair`, `db push`, `apply_migration` ni DDL remoto como atajo.
3. Definir un solo estado canónico de esquema y permisos, comparar ACL/RLS/funciones SECURITY DEFINER por identidad y probarlo desde cero.
4. Tener un entorno aislado con claves exclusivamente de prueba para Stripe y Cloudflare. Nunca introducir secretos de producción en pruebas.
5. Habilitar cuentas sintéticas separadas: comprador, vendedor/host y moderador/revisor. No reutilizar usuarios reales ni información financiera real.
6. Confirmar que no existen deployments accidentales en Cloudflare Workers. El destino de aplicación debe ser Vercel; Supabase es backend/DB; LiveKit + Cloudflare Stream deben ser evaluados como arquitectura de tiempo real/distribución, no como dos despliegues paralelos de la aplicación.
7. Tener observabilidad de prueba: request ID, operation ID, webhook event ID, IDs internos de pago/sala, timestamps y resultado; no guardar ni adjuntar secretos, datos de tarjeta o IP sin procesar.

## 2. Contrato financiero actual detectado en código

### 2.1 Rutas canónicas

| Operación | Ruta | Alcance del código actual |
|---|---|---|
| Iniciar checkout Stripe | `POST /api/checkout` | Ruta canónica. Comprueba sesión, acceso de cuenta, origen, tamaño, dueño/estado de la orden, calcula el total desde la orden y sus líneas, compara importes y moneda, guarda payment orchestration y crea sesión Stripe con clave de idempotencia. Actualmente limita Stripe Checkout a USD. |
| Alias de checkout legado | `POST /api/billing/order-checkout` | En esta rama delega a `/api/checkout`; no debe crear una segunda sesión con lógica paralela. |
| Rail de pagos | `POST /api/payments/rails` | En esta rama delega Stripe a `/api/checkout`; los demás rails conservan rutas específicas y requieren pruebas separadas. |
| Alias de pagos | `POST /api/payments` | Reutiliza el handler de checkout; probar la respuesta y compatibilidad del contrato. |
| Webhook de checkout/billing | `POST /api/billing/webhook` | Procesa eventos Stripe firmados, reclama eventos por ID de proveedor, reconcilia estados de suscripción y orden, y usa RPC de servidor. |
| Alias de webhook de pagos | `POST /api/payments/webhook` | En esta rama delega al mismo handler de billing para evitar dos procesadores Stripe. Configurar una sola URL de webhook en Stripe, no duplicar endpoints. |
| Stripe Connect | `/api/stripe/connect/create-account`, `/api/stripe/connect/account-link`, `/api/stripe/connect/status` | Alta y estado de cuenta conectada. La respuesta de capacidad del proveedor debe verificarse en sandbox; no equivale por sí sola a una transferencia o payout. |
| Wallet | `/api/wallet`, RPC `wallet_pay_order`, refund privado `private.wallet_refund_order` | Código y funciones existentes; los recorridos de asientos y reversos todavía requieren ensayo desde base limpia y reconciliación. |

### 2.2 Proceso atómico de confirmación Stripe

El webhook utiliza `public.process_stripe_checkout_session` (migraciones `20260926205341_20260926150000_atomic_stripe_checkout_webhook.sql` y `20260930130102_credi_fix_stripe_operation_propagation.sql`). Según la definición local revisada, la función:

- bloquea la orden con `FOR UPDATE`;
- compara comprador, sesión, importe menor de moneda y moneda con la orden;
- verifica la payment orchestration del mismo pedido y comprador;
- comprueba estados pagables y trata el estado ya pagado como repetición idempotente;
- marca la orquestación y la orden como pagadas;
- llama a `settle_order_inventory`;
- registra un evento comercial `order_paid`.

Esto **no prueba** una liquidación real al vendedor ni un asiento contable completo: la ruta de confirmación descrita no demuestra por sí sola journal balance, settlement allocation, transferencia Stripe Connect o conciliación con Stripe Balance Transactions/Payouts.

### 2.3 Riesgos de esquema que afectan el cierre financiero

- `20260924134300_wallet_journals_and_refund_schema.sql` aparece solo en el historial remoto Preview y no en el historial remoto Producción; hay que resolver la diferencia antes de probar refund/journal en ambos.
- `public.pay_settlement_allocation(...)` y `public.reverse_settlement_allocation(...)` aparecen en el catálogo de Producción y no en Preview. Sus fuentes no se encuentran en los archivos SQL locales actuales.
- No hay órdenes, productos, tiendas, wallet ledger entries, journal entries ni settlement allocations en los recuentos remotos actuales. No se puede certificar un recorrido financiero con datos reales existentes.
- El checkout Stripe actual rechaza monedas distintas de USD. No declarar multicurrency checkout certificado mientras no exista una prueba del país/moneda soportados y un contrato de conversión/importe menor correcto.
- No se ha revisado una conciliación real entre Stripe charges/payment intents, balance transactions, transfers y payouts. No se deben simular movimientos de dinero de producción.

## 3. Matriz de pruebas financieras

Todas las pruebas se ejecutan en Stripe Test Mode y datos Supabase de prueba. Adjuntar IDs sintéticos; no adjuntar secretos ni datos reales.

| ID | Recorrido | Evidencia positiva exigida | Pruebas negativas / recuperación |
|---|---|---|---|
| FIN-01 | Comprador inicia orden elegible | Orden propia, total calculado desde DB, líneas coincidentes, divisa soportada | Orden ajena, inexistente, pagada, expirada, sin líneas o con importes inconsistentes: no se crea sesión |
| FIN-02 | Checkout Stripe idempotente | Repetir misma Idempotency-Key produce la misma sesión/orquestación; Stripe registra una sola creación efectiva | Misma clave con cuerpo distinto, doble submit concurrente, timeout después de crear sesión, reintento tras error al actualizar DB |
| FIN-03 | Integridad de importes | amount_total y currency devueltos por Stripe coinciden con la orden y productos | Importe o moneda alterados, metadata ajena, comprador no coincidente: RPC rechaza y no cambia orden/stock |
| FIN-04 | Webhook firmado | Firma Stripe válida, evento reclamado y estado procesado; orden/pago/inventario actualizados una vez | Firma inválida, firma expirada, cuerpo cambiado, JSON inválido, payload grande |
| FIN-05 | Webhook duplicado/concurrente | Mismo event ID repetido no duplica pago, evento comercial ni asiento; un solo worker reclama el evento | Entrega paralela, evento en processing, lease obsoleto y reclaim; estado final único |
| FIN-06 | Checkout expirado/fallido | Orden/intent y reserva de inventario pasan a estado fallido/cancelado según política | Evento tardío después de pago; evento de otra orden; sesión no relacionada; no revertir una orden ya progresada |
| FIN-07 | Inventario y concurrencia | Dos compradores compiten por las últimas unidades; una sola reserva/venta válida | Timeout, cancelación, webhook repetido y venta parcial; stock nunca negativo |
| FIN-08 | Comisión y asignación | Commission ledger calculado en servidor; snapshot de tasas/beneficiario/currency verificable | No confiar en comisión enviada por navegador; auto-referido; reintentos; reversos |
| FIN-09 | Wallet double-entry | Por journal y moneda: suma debit = suma credit; cada entrada con journal ID; journal idempotente e inmutable | Falta una pata, moneda cruzada, monto negativo, journal duplicado o modificación posterior: transacción rechazada |
| FIN-10 | Reembolso | Refund asociado a orden y journal original; reversal journal balanceado; referencia idempotente | Refund duplicado, mayor que neto elegible, orden incorrecta, refund concurrente y fallo intermedio |
| FIN-11 | Stripe Connect | Cuenta sandbox vinculada a vendedor correcto; capacidades activas; KYC requerido completado en el entorno de prueba | Cuenta ajena, requisitos pendientes, transfer capability inactiva, cuenta cerrada |
| FIN-12 | Settlement/payout | Allocation por beneficiario y moneda; estado, Stripe transfer ID, balance transaction ID y payout ID rastreables | Transfer duplicada, saldo insuficiente, payout fallido, reversal parcial, disputa/chargeback |
| FIN-13 | Conciliación | Totales internos conciliados contra Stripe charges, balance transactions, fees, transfers y payouts, con diferencia 0 o excepción explicada | Fila ausente, evento reordenado, reembolso parcial, fee distinto, FX/rounding |
| FIN-14 | Seguridad/RLS | Dos compradores y dos vendedores; cada uno solo ve sus órdenes, pagos y wallets | Lectura cruzada, escritura directa a tablas internas, llamada RPC por anon/authenticated, escalada de rol |

### Aceptación FIN

No marcar FIN completo hasta que:
- todas las pruebas aplicables de la matriz se ejecuten desde CI y en un sandbox conectado;
- ningún recorrido crítico se omita por variables de entorno ausentes;
- el estado de orden/pago/inventario derive de webhook firmado, no de parámetros del navegador;
- los asientos sean equilibrados e inmutables, y se verifique reverso;
- payouts/settlements concilien con datos del proveedor;
- existan dos principals diferentes y pruebas negativas de ownership/RLS;
- se archive el reporte de reconciliación y los event IDs del sandbox.

## 4. Contrato LIVE actual detectado en código

| Operación | Ruta / servicio | Alcance del código actual |
|---|---|---|
| Crear/listar sesiones | `GET/POST /api/live` | Crea y lista salas; el estado no debe presentarse como emisión real hasta provisionar transporte y recibir callback válido. |
| Administrar transporte | `POST /api/live/stream` | Provision, credentials, rotate, enable y disable del input Cloudflare asociado a sala propia. |
| Webhook proveedor | `POST /api/live/cloudflare-webhook` | En esta rama valida Webhook-Signature sobre raw body, usa cliente administrativo después de verificar firma, registra `webhook_events`, evita duplicados, actualiza estado y solicita replay. |
| Productos LIVE | `/api/live/products` | Pin/consulta de productos; requiere host/room/product ownership y stock. |
| Chat LIVE | `/api/live/chat` | Mensajería y moderación; necesita entrega realtime probada con dos usuarios. |
| Provider adapter | `src/lib/cloudflare/stream.ts` | Crea/consulta/activa/rota inputs y enumera videos del input en Cloudflare Stream. |
| LiveKit | No integrado en `main` | Hay PRs abiertos con transportes LiveKit que se solapan; no está certificado el ciclo LiveKit de tokens/rooms/participants/webhooks. |

La dirección arquitectónica solicitada es LiveKit para sesiones de baja latencia/RTC y Cloudflare Stream para distribución/replay. El código de `main` revisado hoy implementa Cloudflare Stream, pero no evidencia todavía el puente LiveKit→Stream. No fusionar a ciegas PRs alternativos (#94, #103, #114): elegir un solo adaptador canónico, extraer contratos comunes y eliminar transportes duplicados.

## 5. Matriz de pruebas LIVE

| ID | Recorrido | Evidencia positiva exigida | Pruebas negativas / recuperación |
|---|---|---|---|
| LIVE-01 | Host autenticado crea sala | Sala persistida con host correcto y estado de provisionamiento; input provider ID vinculado | Usuario sin acceso, cuenta suspendida, origen ajeno, rate limit |
| LIVE-02 | Provisionamiento de input | Cloudflare input creado; RTMPS/WHIP/URLs no se exponen a otros usuarios | Credenciales ausentes, 401/403 proveedor, 429/5xx, timeout y retry idempotente |
| LIVE-03 | Emisión real | Encoder de prueba publica; input cambia a connected; playback URL entrega vídeo | Sin fuente de vídeo, stream key rotada, input deshabilitado, reconexión |
| LIVE-04 | Webhook | Firma válida actualiza sala y registra evento procesado | Firma ausente/incorrecta, timestamp fuera de tolerancia, raw body alterado, duplicado, replay |
| LIVE-05 | Viewer playback | Viewer autorizado recibe HLS y vídeo estable; viewer count consistente | Sala privada, URL expirada/firmada, acceso anónimo o sala terminada |
| LIVE-06 | Chat y reacciones | Host y viewer distintos reciben mensajes y eventos realtime | No miembro, bloqueado, moderación, desconexión y reconnect |
| LIVE-07 | Pinning de productos | Host fija producto de su tienda activa con stock disponible | Producto ajeno/inactivo, stock cero, sala de otro host |
| LIVE-08 | Moderación y seguridad | Moderador autorizado aplica silencio/bloqueo y registro de acción | Host no puede elevar permisos; viewer no puede moderar |
| LIVE-09 | Finalización y replay | Evento disconnected finaliza sala; video listo se asocia a replay URL; estado pending se reintenta | Webhook retrasado, vídeo aún no disponible, input eliminado, reintento duplicado |
| LIVE-10 | Fallo del proveedor | Logs/request IDs; estado degradado visible; reintento no crea sala/input duplicado | Credencial revocada, rate limit, error de playback, recuperación |
| LIVE-11 | LiveKit RTC (pendiente de integración) | Token con identidad/room grants mínimos; publish/subscribe entre dos clientes; reconexión y webhook | Token expirado, room ajena, participant spoofing, publish sin permiso |
| LIVE-12 | Puente RTC→Stream (pendiente) | Fuente LiveKit se distribuye por Cloudflare Stream y replay queda asociado a la misma sala/operation ID | Interrupción del bridge, audio/video desincronizado, reingest y deduplicación |

### Aceptación LIVE

No declarar LIVE certificado hasta que un host y al menos un viewer distintos completen un stream real de prueba, el webhook firmado se registre una sola vez, haya playback HLS verificable, chat realtime, moderación, pinning de producto, finalización, replay listo y recuperación ante error. Si LiveKit sigue fuera de `main`, la certificación de la arquitectura objetivo permanece pendiente, aunque Cloudflare Stream aislado funcione.

## 6. Formato de evidencia obligatoria

Por cada prueba aprobada, guardar una fila con:

| Campo | Contenido |
|---|---|
| Test ID | FIN-xx o LIVE-xx |
| Commit SHA | Código probado |
| Environment | Supabase/Vercel/Stripe/Cloudflare test environment |
| CI run | URL del run y job |
| Executed at | UTC |
| Actors | IDs sintéticos comprador/vendedor/host/viewer |
| Order/Operation | UUIDs internos sintéticos |
| Provider event | Stripe event ID o hash del webhook Cloudflare |
| Internal records | payment orchestration, ledger journal, settlement allocation, room/input IDs |
| Result | pass/fail/blocked/skipped |
| Negative checks | Denegaciones esperadas y status code |
| Reconciliation | Monto/moneda débito-crédito; Stripe balance transaction/payout o replay video UID |
| Owner | Persona responsable que acepta el módulo |
| Evidence link | Log/report/artifact; secretos y PII siempre redactados |

Los skips no cuentan como pass. Los runs cancelados o `action_required` tampoco cuentan como pass. La prueba de preview de Vercel no sustituye un test Supabase, Stripe o Cloudflare.

## 7. Estado de aceptación actual

| Gate | Estado |
|---|---|
| Respaldo completo Producción | BLOQUEADO — no hay roles/schema/data exportados y verificados |
| Respaldo completo Preview | BLOQUEADO — no hay roles/schema/data exportados y verificados |
| Restore rehearsal | BLOQUEADO — depende de backups aceptados |
| Migraciones y esquema Production/Preview | BLOQUEADO — divergencia 12 vs 31, 14 orphans sin SQL local |
| RLS / funciones / grants | PENDIENTE — políticas y SECURITY DEFINER divergen |
| Stripe Test Mode checkout/webhook | PENDIENTE — código estático; no se ha ejecutado un checkout de prueba real |
| Wallet/refunds/journals | BLOQUEADO — lineage y esquema no reconciliados |
| Seller settlement / payout reconciliation | BLOQUEADO — RPC settlement sólo en Production, no hay allocations |
| Cloudflare Stream real | PENDIENTE — no se ha ejecutado un broadcast test con proveedor |
| LiveKit RTC | AUSENTE EN MAIN |
| LiveKit→Cloudflare bridge | AUSENTE / PENDIENTE DE DISEÑO Y PRUEBA |
| Certificación financiera y LIVE | **NO CERTIFICADO** |

## 8. Regla de producción

La aceptación de los recorridos sandbox no autoriza automáticamente movimientos reales. Activar claves live, crear cargos, transferir fondos, emitir payouts o cambiar el esquema de Producción exige una aprobación separada, evidencia de backup/restauración, revisiones legales/financieras y un plan de rollback firmado.
