# Registro Maestro CREDI — inventario generado

Este archivo se genera localmente con scripts/generate-master-gap-register.mjs. Es un inventario estático, no una certificación de runtime.

| Artefacto | Cantidad |
|---|---:|
| API Route Handlers | 89 |
| Páginas App Router | 105 |
| Migraciones SQL locales | 250 |
| Archivos de prueba detectados | 48 |
| Componentes UI | 76 |
| Servicios / librerías / configuración / Edge Functions | 164 |
| Workflows CI/CD | 11 |
| Filas del registro CSV | 886 |

## Relación por dominio

| Módulo | APIs | Páginas | Tablas referenciadas/DDL | RPC referenciadas/DDL | Migraciones relacionadas | Pruebas | Responsable propuesto |
|---|---:|---:|---:|---:|---:|---:|---|
| Identity & Access | 2 | 10 | 3 | 11 | 27 | 4 | Security owner + Platform Engineering |
| Marketplace & Catalog | 5 | 12 | 13 | 0 | 24 | 1 | Marketplace product owner + Engineering |
| Orders & Inventory | 2 | 3 | 7 | 2 | 16 | 4 | Commerce domain owner |
| Payments, Wallet & Settlement | 14 | 4 | 42 | 38 | 58 | 6 | Finance/Payments owner + Security |
| Affiliate Growth | 1 | 4 | 36 | 17 | 21 | 2 | Growth product owner |
| B2B & Negotiation | 11 | 7 | 19 | 12 | 23 | 0 | B2B product owner |
| Credi LIVE & Chat | 7 | 2 | 34 | 30 | 43 | 2 | Realtime/Media owner |
| Social & Marketing | 4 | 4 | 32 | 9 | 24 | 1 | Growth/Trust owner |
| CREDI INTELLIGENCE | 7 | 2 | 23 | 2 | 24 | 0 | AI governance owner + Platform Engineering |
| CREDI-CREDIT AI | 1 | 1 | 3 | 1 | 4 | 2 | Credit product owner + Compliance/Legal + Human reviewer |
| CREDI-SUPPLY AI | 0 | 3 | 4 | 0 | 2 | 0 | Supply product owner + Procurement/Compliance |
| CREDI-CATALOG AI | 5 | 2 | 14 | 3 | 10 | 0 | Catalog product owner |
| CREDI-FLEX AI | 1 | 1 | 6 | 0 | 10 | 0 | Logistics operations owner |
| CREDI-LOCKER | 1 | 1 | 2 | 0 | 6 | 0 | Logistics operations owner |
| CREDI-ESCROW | 1 | 1 | 5 | 0 | 12 | 0 | Finance/Legal owner |
| Compliance & KYC/KYB | 6 | 2 | 9 | 3 | 14 | 1 | Compliance officer + Security |
| Taxation | 0 | 0 | 16 | 10 | 17 | 1 | Tax/Finance owner + Local tax counsel |
| Reputation & Trust | 1 | 1 | 1 | 4 | 7 | 0 | Trust & Safety owner |
| Developer Platform | 7 | 1 | 5 | 1 | 6 | 0 | Developer platform owner + Security |
| Jobs & Services | 0 | 3 | 3 | 2 | 2 | 0 | Services product owner |
| Notifications & Support | 0 | 1 | 0 | 0 | 2 | 0 | Customer operations owner |
| Observability & Security | 2 | 0 | 6 | 6 | 11 | 1 | Security/SRE owner |
| Platform / Shared | 11 | 40 | 19 | 11 | 55 | 23 | Platform Engineering |

## Límites del análisis

- La relación SQL se extrae mediante expresiones regulares de DDL y llamadas Supabase visibles. SQL dinámico, funciones invocadas por texto, dependencias indirectas y políticas generadas por procedimientos pueden requerir revisión manual.
- Una coincidencia de auth/role/validation/rate-limit es solo una señal de código. No prueba autorización correcta, aislamiento entre usuarios ni ejecución de RLS.
- Las migraciones listadas son archivos del repositorio. La presencia local no prueba que Producción o Preview las hayan aplicado.
- Los tests cuentan como artefactos; el registro no afirma que hayan pasado. Los casos con test.skip/skip condicional deben registrarse como no ejecutados.
- Las integraciones deben verificarse con credenciales de entorno, webhooks reales de prueba, logs del proveedor y journeys E2E. Un paquete o variable de entorno no basta.
- Revisa manualmente todas las filas con status *_UNVERIFIED antes de cambiar el estado a CERTIFIED.

CSV maestro: docs/audits/MASTER_GAP_REGISTER.csv
