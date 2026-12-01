# Credi LIVE Studio Ultra Premium

Estado: especificación de producto y arquitectura. Este documento no certifica ni declara implementadas las funciones futuras.

## 1. Objetivo del producto

Convertir Credi LIVE en un estudio integrado de producción, comunidad y comercio: una única sala coordinada por Credi, con experiencias específicas para anfitrión, invitados, moderadores y espectadores.

La experiencia debe ser premium por claridad, control y fiabilidad; no por acumular paneles o efectos. El contenido en emisión debe permanecer visible, las acciones críticas deben estar a un clic y cada función debe mostrar un estado verificable.

### Principios de diseño

- Una sala, un estado autoritativo y un único plano de control Credi.
- Vercel aloja APIs y aplicación; Supabase controla identidad, permisos, datos y eventos de negocio; LiveKit transporta audio/vídeo y participantes; Cloudflare Stream entrega replays/VOD cuando se habilite.
- OBS es una entrada profesional compatible, no un requisito para emitir desde navegador.
- No presentar un ajuste JSON, una tabla SQL o un botón como una función terminada: cada capacidad requiere API, permisos, interfaz, telemetría y pruebas.
- La emisión y la grabación son estados distintos. Una sala LIVE no implica que exista un replay.
- Todas las capacidades se activan mediante feature flags por país, tipo de cuenta y estado de certificación.

## 2. Estado comprobado y límites

La rama `main` consultada conserva la integración LIVE histórica basada en Cloudflare Stream. El PR #114 (`feat/credi-livekit-multitransport`) propone la transición a LiveKit WebRTC + OBS WHIP y añade pruebas del webhook y de calidad de conexión. El PR permanece abierto y en borrador; no debe confundirse con una función integrada en Producción.

| Área | Base comprobada | Lo que todavía no debe anunciarse como terminado |
|---|---|---|
| Salas | Crear, listar, programar y finalizar sesiones; campos de espectadores y métricas agregadas | Calendario completo de eventos, recordatorios multicanal y analítica de cohortes |
| Chat | Comentarios, lectura en tiempo real y reacciones | Comentarios fijados, respuestas de voz, preguntas destacadas y consola de moderación completa |
| Comercio | API de productos asociados a una sala y fijación de un producto | Carrito/checkout sincronizado, atribución de ventas en directo y overlays de conversión |
| Moderación | El código de chat filtra palabras registradas; la rama del PR incluye tablas de moderadores y palabras bloqueadas | Gestión integral de roles, mute temporal, expulsión, bloqueos, reportes, apelaciones y auditoría visual |
| Invitados | La rama del PR contempla la configuración `guest_stage` | Invitaciones, sala de espera, aceptación, distribución de pantalla y control de hasta ocho invitados |
| Encuestas / Q&A | Hay configuración preparada para Q&A en la rama de trabajo | Modelos, APIs, interfaz, votación única y selección de preguntas |
| Sorteos / cofres | La rama de trabajo incluye una tabla de giveaways | No equivale a cofres de comunidad; cualquier recompensa debe tener reglas visibles, gratuitas y no monetarias |
| Producción PC | OBS WHIP está previsto en la rama del PR | Studio propio con escenas, fuentes, macros y cliente de escritorio certificado |
| Captura de pantalla | LiveKit soporta publicación de pantalla; falta integrarla en Credi Studio | Captura de juegos/ventanas, mezcla de fuentes y control de escenas propios |
| Replays | Campos de replay y compatibilidad histórica de Stream | Egress nuevo, consentimiento, almacenamiento, procesamiento, reproducción y clips. En las salas nuevas de la rama LiveKit, la grabación permanece desactivada |
| Monetización LIVE | El proyecto tiene Stripe y facturación de planes | Regalos, saldos de creador, membresías LIVE y liquidación son productos distintos que requieren diseño y controles propios |
| Edad y privacidad | No se ha certificado un control de edad LIVE integral | Restricción de audiencia, verificación de edad, elegibilidad financiera y controles especiales para menores |

**Regla de certificación:** cada fila futura solo pasa a «Disponible» después de pruebas automatizadas, pruebas de permisos/RLS, verificación de eventos y validación de interfaz. Un build verde por sí solo no basta.

## 3. Experiencia Ultra Premium por perfil

### 3.1 Anfitrión — LIVE Control Room

Pantalla de operación con cuatro áreas claras:

1. **Escenario:** vídeo principal, vista previa, estado de señal, micrófono, cámara, participantes y calidad de conexión.
2. **Audiencia:** espectadores, chat, comentarios fijados, preguntas, encuestas, reacciones y alertas.
3. **Producción:** escenas, fuentes, overlays, audio, captura de pantalla y estado de grabación.
4. **Comercio:** producto fijado, catálogo, enlaces de producto, pedidos atribuibles y panel de ventas.

La vista de emisión debe tener controles visibles para iniciar/detener cámara, micrófono, pantalla, invitado y transmisión. La finalización exige confirmación; un fallo de red nunca debe marcar silenciosamente una sesión como finalizada.

### 3.2 Espectador

- Reproductor adaptable, chat en tiempo real y reacciones.
- Acceso a productos fijados sin abandonar la emisión.
- Encuestas y preguntas con estado de envío/voto.
- Indicador explícito cuando un LIVE se graba.
- Controles de privacidad, reportar, bloquear y salir.
- Interfaz móvil accesible sin paneles superpuestos que oculten el vídeo o los controles.

### 3.3 Moderador

- Cola de comentarios y preguntas.
- Silenciar durante un plazo, bloquear, retirar comentario y reportar.
- Gestión de palabras y patrones de spam.
- Historial de acciones con autor, fecha, sala, objetivo y motivo.
- Permisos granulares: moderar chat no concede acceso a cobros, configuración financiera ni control de cuenta del anfitrión.

## 4. Interacción y participación

### Chat avanzado

- Mensajes con límite, filtros normalizados, rate limits, slow mode y antispam.
- Responder/fijar comentario; el anfitrión puede destacarlo en escenario y responder de viva voz.
- Reacciones agregadas con limitación por usuario para evitar abuso.
- Preguntas separadas del chat normal, con votos de utilidad y estado: recibida, seleccionada, respondida o archivada.
- La voz del anfitrión no debe generarse automáticamente a partir de mensajes privados; cualquier lectura en voz alta es una acción explícita del anfitrión.

### Invitados — Multi-guest

- Diseño objetivo: anfitrión + hasta ocho plazas de invitado, sujeto a pruebas de capacidad, latencia y coste del plan LiveKit.
- Invitación con aceptación explícita, sala de espera y vista previa antes de publicar cámara/micrófono.
- El anfitrión puede silenciar, retirar, cambiar el foco y cerrar la plaza.
- Roles de anfitrión, invitado y espectador con tokens y permisos diferentes.
- No admitir invitaciones abiertas de desconocidos a cuentas de menores. Aplicar controles de privacidad y separación de audiencias por edad.

### PK — Duelo comunitario

- Emparejamiento consentido, duración configurable y pausa/cancelación disponibles.
- Puntuación transparente basada por defecto en acciones gratuitas y no monetarias: reacciones válidas, participación en encuestas y actividad legítima.
- Sin apuestas, cuotas, pagos para entrar ni premios canjeables en efectivo.
- Antifraude contra spam, cuentas automatizadas, granjas de reacciones y manipulación de espectadores.

### Encuestas y Q&A

- Encuestas con pregunta, opciones, apertura, cierre y resultados en directo.
- Un voto por usuario elegible, con reglas visibles y registro auditable.
- Preguntas con cola priorizada, selección y respuesta; el anfitrión/moderador puede ocultar datos personales antes de destacar una pregunta.
- Cerrar o reiniciar una actividad no debe borrar sus resultados históricos.

### Cofre de comunidad — diseño seguro

El concepto se implementará como **recompensa comunitaria gratuita y predecible**, no como caja aleatoria de valor económico:

- Se desbloquea al alcanzar una meta pública de participación o permanencia.
- El premio se muestra antes de participar y es no transferible, no canjeable por dinero y sin valor de retiro.
- No se compra una oportunidad, no hay pago por abrirlo y no se usan probabilidades ocultas.
- Para menores, solo insignias, temas, stickers o reconocimientos no monetarios.
- El sistema debe prevenir que la mecánica presione a mantener la sesión abierta de forma compulsiva.

## 5. Producción y Credi LIVE Studio

### Modo móvil

- Cámara frontal/trasera, micrófono, orientación, previsualización y controles de conexión.
- Resolución adaptativa según dispositivo y red.
- Efectos de color, marcos y fondos virtuales opcionales procesados localmente cuando sea viable.
- Los efectos no deben alterar proporciones corporales, rasgos ni apariencia física de forma orientada a crear ideales de belleza. Priorizar fondos, iluminación, color y overlays.
- La captura requiere permiso del sistema y debe mostrar claramente cuándo cámara, micrófono o pantalla están activos.

### Modo PC

**Fase inicial web:** captura de pantalla, ventana o pestaña mediante permisos del navegador, publicación como pista LiveKit y panel de audio/vídeo. La disponibilidad de audio del sistema depende del navegador y sistema operativo.

**Ruta profesional:** OBS WHIP como entrada, con escenas y fuentes producidas en OBS. LiveKit Ingress puede transcodificar WHIP y generar capas simulcast cuando se habilita esa opción; debe medirse con perfiles reales de bitrate y espectadores.

**Studio de Credi posterior:** compositor propio de escenas y fuentes, con una arquitectura que pueda empaquetarse como aplicación de escritorio una vez que la captura web esté validada. No declarar un binario nativo hasta que exista, esté firmado, distribuido y probado.

### Escenas y fuentes

Escenas iniciales sugeridas:

- Inicio / cuenta atrás.
- Cámara y conversación.
- Juego / pantalla.
- Invitados.
- Descanso.
- Cierre.

Fuentes: cámara, micrófono, pantalla, ventana, pestaña, imagen, vídeo, texto, marco, alerta y producto fijado. El orden, visibilidad, volumen y posición deben guardarse por creador. Las alertas nunca deben tapar controles ni contenido esencial.

### Perfil de vídeo

- Presets iniciales: 720p y 1080p, 30 FPS; 60 FPS solo cuando el dispositivo, la fuente, la red y el destino lo soporten.
- Bitrate adaptativo y presets visibles: Ahorro, Equilibrado y Alta calidad.
- Indicadores: RTT, pérdida, jitter, bitrate, calidad de participante, cuadros descartados y reconexión.
- H.264 + Opus como perfil de interoperabilidad inicial en la ruta OBS; validar cada combinación de encoder, WHIP y transcodificación.
- El sistema no prometerá 1080p60 estable si la red o el hardware no lo sostienen.

### Alertas

Eventos visuales discretos para nuevos seguidores, reacciones, comentarios destacados, invitaciones aceptadas, objetivos de comunidad y compras elegibles. Los datos personales y financieros nunca se mostrarán en overlays públicos.

## 6. Seguridad, moderación y edad

### Moderación

- Máximo configurable de 20 moderadores por sala como límite de producto inicial.
- Permisos separados para silenciar, retirar mensajes, bloquear usuarios, administrar preguntas y administrar productos.
- Silenciamiento temporal con duración; bloqueo persistente con posibilidad de revisión; expulsión de una sesión y revocación del token.
- Filtro de palabras con normalización Unicode, mayúsculas/minúsculas, espacios y variantes comunes.
- Protección contra spam, repetición, enlaces abusivos, suplantación e inundación de eventos.
- Registro de auditoría inmutable para decisiones de moderación y revisión de falsos positivos.

### Protección de menores

- La edad se verifica en servidor con un mecanismo proporcional y privacidad por diseño. No basta un interruptor en la interfaz ni una fecha editable por el usuario.
- Las sesiones y funciones de audiencia deben seguir las reglas aplicables por país y categoría de cuenta.
- Cuentas menores: sin compras de regalos, monedas, membresías LIVE de pago, saldo canjeable ni retiros. No existe bypass de edad.
- Las funciones de invitación y contacto deben aplicar medidas reforzadas contra interacción no solicitada entre adultos desconocidos y menores.
- Si un anfitrión activa una restricción de audiencia +18, el acceso se controla en backend y no solo ocultando el reproductor.
- Minimizar almacenamiento de fechas/documentos; conservar únicamente la señal de elegibilidad necesaria y el registro de cumplimiento.

### Monetización adulta

La arquitectura puede preparar funciones financieras para creadores que hayan sido verificados como adultos, pero no se habilitan para menores:

- Regalos digitales con precio, nombre, animación y confirmación de compra visibles.
- Registro de transacción idempotente y libro contable separado del saldo general.
- Membresías LIVE con beneficios concretos, cancelación clara y acceso revocable.
- Liquidación/retiros solo para cuentas adultas elegibles, identidad aprobada y países habilitados.
- Límites de gasto, comprobantes, protección de reembolsos, antifraude y revisión de disputas.
- La liberación comercial requiere revisión legal, fiscal y del proveedor de pagos por país. La existencia de Stripe en el proyecto no certifica esta funcionalidad.

No se usarán regalos pagados para decidir el ganador de un PK ni se incluirán cofres pagados de premio aleatorio.

## 7. LIVE Center: estadísticas, grabaciones y clips

### Analítica

Métricas separadas y definidas:

- Espectadores concurrentes, espectadores únicos y minutos vistos.
- Duración media, retención por minuto y abandonos.
- Nuevos seguidores atribuibles al evento.
- Comentarios, preguntas, reacciones y participación en encuestas.
- Impresiones, clics de producto, añadir al carrito, checkout y ventas atribuidas.
- Calidad técnica: RTT, pérdida, jitter, bitrate, fallos de conexión y tiempo de recuperación.

No inferir ventas a partir de clics ni seguidores a partir de visitas. Cada métrica necesita una fuente y una regla de deduplicación.

### Replays y clips

- Grabación desactivada por defecto hasta disponer de consentimiento y almacenamiento probados.
- Aviso claro antes de iniciar la grabación; gestionar el consentimiento de invitados y la privacidad de la audiencia.
- LiveKit Egress produce la grabación de sala o pistas; al finalizar se valida el objeto, se procesa para VOD y se publica mediante Cloudflare Stream.
- Guardar estado de trabajo: solicitado, grabando, procesando, disponible, fallido, eliminado.
- Reintentos idempotentes, enlaces de reproducción firmados cuando corresponda, política de retención y eliminación.
- Editor de clips con marcadores de momentos destacados, selección de inicio/final, vista previa y publicación con controles de derechos.
- Un webhook `egress_ended` no demuestra que exista un archivo reproducible: comprobar almacenamiento y reproducción completa.

## 8. Arquitectura lógica

| Capa | Responsabilidad |
|---|---|
| Vercel | UI, API Routes, tokens efímeros y orquestación |
| Supabase Auth + RLS | Identidad, roles, permisos, reglas por sala y aislamiento |
| Supabase Postgres | Salas, invitados, mensajes, moderación, encuestas, preguntas, eventos, métricas y libro contable |
| Supabase Realtime / LiveKit data | Eventos de interacción y sincronización de estado |
| LiveKit WebRTC | Publicación, participantes, pistas, calidad y reconexión |
| LiveKit Ingress | Entrada OBS/WHIP |
| LiveKit Egress | Grabación y composición cuando esté habilitada |
| Cloudflare Stream | Procesamiento y entrega de replays/VOD |
| Stripe | Cobros y suscripciones de adultos elegibles, tras revisión de cumplimiento |

### Entidades de datos por diseñar

Las tablas existentes de salas, mensajes, productos LIVE, reacciones, moderadores, palabras bloqueadas y giveaways deben revisarse antes de ampliar el esquema. Las nuevas capacidades se modelarán con tablas y políticas específicas, por ejemplo:

- `chat_live_stage_invites` / `chat_live_stage_participants`
- `chat_live_polls`, `chat_live_poll_options`, `chat_live_poll_votes`
- `chat_live_questions`, `chat_live_question_votes`
- `chat_live_moderation_actions`, `chat_live_user_restrictions`
- `chat_live_pk_matches`, `chat_live_pk_scores`
- `chat_live_community_rewards`
- `chat_live_events` con ID de proveedor único para idempotencia
- `chat_live_recordings`, `chat_live_clips`
- `chat_live_analytics_events`
- Para monetización adulta futura: catálogo, transacciones y asientos contables específicos, sin mezclar fondos de creadores con el saldo de usuario.

No ejecutar migraciones nuevas hasta cerrar respaldos, verificar las dos bases y preparar una restauración aislada. Este documento no modifica ni propone ejecutar SQL ahora.

### APIs futuras orientativas

- `/api/live/stage/invites`, `/api/live/stage/participants`
- `/api/live/moderation/actions`, `/api/live/moderation/keywords`
- `/api/live/polls`, `/api/live/questions`
- `/api/live/pk`
- `/api/live/community-rewards`
- `/api/live/analytics`
- `/api/live/recordings`, `/api/live/clips`

Las rutas son propuestas, no endpoints existentes. Todas deben validar usuario, sala, rol, edad cuando corresponda, límite de frecuencia, origen y permisos RLS. El navegador nunca decide por sí solo que un usuario es moderador, que una sala está en directo o que un pago es válido.

## 9. Plan de entrega por fases

| Fase | Entrega | Criterio de salida |
|---|---|---|
| 0 — Base segura | Reconciliar #114, backups, RLS, roles, eventos idempotentes y feature flags | Restauración probada y contratos de API verificados |
| 1 — Interacción | Chat avanzado, fijar mensajes, encuestas, Q&A y moderación | Pruebas API, RLS, realtime, Playwright y abuso |
| 2 — Multi-guest | Invitaciones, sala de espera, plazas, permisos y layouts | Pruebas con anfitrión + ocho invitados, reconexión y expulsión |
| 3 — Studio PC | Captura de pantalla, escenas, fuentes, overlays, perfiles y OBS | Prueba física de audio/vídeo en Windows y navegador; sesiones prolongadas |
| 4 — LIVE Center | Egress, VOD, replay, clips y métricas | Archivo real reproducible, consentimiento y atribución validada |
| 5 — Monetización adulta | Regalos, membresías y liquidación con bloqueos por edad/país | Validación de pagos, libro contable, reembolsos, antifraude y revisión de cumplimiento |

Las fases no son promesas de fecha ni autorización para alterar Producción. Cada fase se entrega en una rama/PR revisable, con evidencia de CI y pruebas de entorno.

## 10. Criterios globales de aceptación

1. Una interrupción temporal no crea salas duplicadas ni finaliza una emisión automáticamente.
2. Ningún participante puede publicar sin un token válido y permisos de sala.
3. Solo el anfitrión y moderadores autorizados pueden ejecutar acciones de moderación.
4. Una repetición de webhook no duplica transacciones ni métricas.
5. Los invitados aceptan antes de publicar cámara/micrófono y pueden salir en cualquier momento.
6. La grabación muestra estado y consentimiento y no se publica antes de verificarse.
7. Las compras y los retiros están bloqueados para menores y cuentas no elegibles, también desde la API.
8. Los objetivos comunitarios no fuerzan gasto ni convierten recompensas aleatorias en dinero.
9. El Studio mantiene legibles el vídeo, el chat y los controles en móvil y PC.
10. Producción solo se certifica con pruebas reales de emisión, reproducción, permisos, moderación, pagos (cuando corresponda), seguridad y restauración.

## 11. Referencias técnicas

- LiveKit rooms, participants and tracks: https://docs.livekit.io/intro/basics/rooms-participants-tracks/
- LiveKit screen sharing: https://docs.livekit.io/transport/media/screenshare/
- LiveKit Ingress / WHIP: https://docs.livekit.io/transport/media/ingress-egress/ingress/
- WHIP transcoding and simulcast: https://docs.livekit.io/transport/media/ingress-egress/ingress/transcode/
- LiveKit RoomComposite Egress: https://docs.livekit.io/transport/media/ingress-egress/egress/composite-recording/
- LiveKit Egress examples: https://docs.livekit.io/reference/other/egress/examples/

**Conclusión:** Credi LIVE Studio Ultra Premium es una ampliación por módulos del transporte LIVE, no un cambio de proveedor. El primer objetivo es cerrar la base segura e interactiva; después se agregan producción avanzada, replay y funciones financieras adultas, cada una certificada por separado.
