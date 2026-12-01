# CREDI-CREDIT AI — fase inicial de solicitudes comerciales

Estado: **implementación inicial de intake; no es un sistema crediticio productivo ni un motor de underwriting**.

## Qué está implementado en esta fase

- Página /credi-credit para cuentas propietarias de negocios activos y verificados.
- POST /api/credi-credit/cases para registrar solicitudes comerciales con validación estricta, autenticación, verificación de propiedad del negocio, control distribuido de frecuencia, protección de origen e idempotencia.
- GET /api/credi-credit/cases para consultar exclusivamente las solicitudes de la persona autenticada.
- Tablas public.credi_credit_cases y public.credi_credit_case_events.
- RLS, privilegios mínimos, bitácora disparada por trigger y prueba SQL de límites de autorización.
- Datos mínimos: negocio, finalidad, importe solicitado, moneda, jurisdicción, versión de autorización de contacto y marcas de tiempo.

## Qué NO hace

Esta fase no calcula puntuaciones, probabilidades de impago ni límites de crédito; no consulta burós ni bancos; no aprueba ni rechaza; no fija intereses; no firma contratos; no desembolsa ni cobra; no ejecuta decisiones automatizadas. review_required permanece activado. El estado completed significa cierre administrativo del expediente, no concesión crediticia.

La señal de /api/risk/signal pertenece a reputación/operaciones y no se reutiliza como score de solvencia.

## Separación de responsabilidades

- **Solicitante:** crea y consulta sus solicitudes; no cambia estados ni escribe eventos.
- **Motor de aplicación:** valida que el solicitante sea propietario de una tienda activa y verificada y registra el caso.
- **Bitácora:** añade eventos de forma interna cuando se crea el caso o cambia su estado.
- **Revisión:** debe ser humana y estar separada de la interfaz del solicitante. El endpoint de decisión del revisor, matriz de políticas, expediente probatorio y apelación aún no se han certificado.
- **Fondos:** no hay integración con Stripe Connect, wallet, ledger o desembolso para crédito en esta fase.

## Siguiente cierre obligatorio antes de producción crediticia

1. Definir país, tipo de prestatario, producto, prestamista legal, licencia, originación, servicing y fuente de financiación por jurisdicción.
2. Dictamen jurídico local sobre crédito empresarial/consumo, protección de datos, transparencia, publicidad, tasas, cobro, AML/KYC y prevención de sobreendeudamiento.
3. DPIA cuando proceda, registro de actividades, bases jurídicas y plazos de conservación, información al titular, acceso/rectificación/supresión y gestión de incidentes.
4. Si se propone IA para evaluar la solvencia de personas físicas, clasificar el sistema conforme al AI Act, documentar gobernanza de datos/modelo, validación independiente, supervisión humana, explicación, monitorización de sesgos y posibilidad de impugnación. No activar scoring hasta completar ese gate.
5. Contrato con proveedor de datos autorizado, evaluación de calidad/procedencia, consentimiento/base jurídica y mecanismo de corrección de datos.
6. Matriz de decisión humana, doble control para excepciones, separación entre originación y aprobación, evidencia y auditoría.
7. Pruebas de seguridad/RLS, abuso, idempotencia, retención, borrado, aislamiento entre negocios y E2E con datos sintéticos.
8. Integración de desembolso y cobro únicamente después de reconciliación financiera, salvaguardas de fondos y pruebas de reversión.

## Evidencia y aceptación de esta fase

La fase solo puede declararse integrada cuando la migración se ejecute en un proyecto Supabase de prueba desde cero, las pruebas SQL y unitarias pasen, TypeScript/build estén verdes y un E2E con dos cuentas verifique que una empresa no puede consultar ni alterar el expediente de otra. Esta rama todavía no acredita esos resultados ni ha aplicado la migración remota.
