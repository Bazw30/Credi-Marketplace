# Credi LIVE — arquitectura y operación de producción

## Arquitectura oficial

Credi LIVE utiliza una única ruta de publicación y distribución:

`Cámara + micrófono del navegador → LiveKit Cloud (WebRTC) → LiveKit Egress → Cloudflare Stream Live Input → HLS/DASH + replay`

Responsabilidades:

- **Credi Studio (Next.js en Vercel):** autentica al propietario, crea la sala LIVE y provisiona el Live Input de Cloudflare. Entrega al navegador únicamente un token LiveKit de corta duración.
- **LiveKit Cloud:** crea la sala realtime y recibe las pistas de cámara, micrófono y participantes por WebRTC. No se usa un software de codificación externo como paso obligatorio.
- **LiveKit Egress:** compone la sala y entrega su salida al Live Input de Cloudflare mediante una conexión RTMPS privada de servidor a servidor. La URL y la clave de ingestión permanecen dentro del backend; nunca se envían al navegador.
- **Cloudflare Stream:** recibe el Live Input, distribuye HLS/DASH, genera la grabación automática y conserva la fuente oficial del replay.
- **Supabase:** persiste salas, propietarios, estado, metadatos de transporte no secretos, chat, productos asociados, eventos y enlace de replay.

Vercel/Next.js Node.js es el runtime del adaptador. No se ejecutan Cloudflare Workers como plataforma de Credi.

## Secuencia de publicación

1. El propietario crea o programa una sala desde `/live`.
2. Credi crea el Live Input de Cloudflare y conserva su `inputId`, URLs públicas de playback y parámetros de grabación en metadatos de servidor.
3. El Studio solicita a `/api/live/livekit` un token de propietario, limitado a una sala y con expiración corta.
4. El navegador conecta el SDK LiveKit, obtiene permiso para cámara y micrófono y publica las pistas mediante WebRTC.
5. Credi solicita al backend iniciar LiveKit Egress. El backend usa el secreto LiveKit y la credencial privada del Live Input para establecer la salida RTMPS hacia Cloudflare.
6. Cloudflare confirma la señal mediante `live_input.connected`; el webhook autenticado actualiza la sala a `live`.
7. Los espectadores consumen HLS/DASH desde Cloudflare. El chat y el comercio LIVE permanecen integrados en Credi.
8. Al finalizar, Credi detiene Egress, deshabilita el Live Input, espera a que Cloudflare procese la grabación y sincroniza el replay usando el mismo `inputId`, `videoId` y ventana temporal.

Una previsualización local o una sala conectada a LiveKit no equivale por sí sola a una transmisión LIVE distribuida. La sala sólo se marca como LIVE después de la confirmación de Cloudflare.

## Variables privadas de Vercel Preview

Configurar como secretos de servidor:

### LiveKit Cloud

- `LIVEKIT_URL`: URL WebSocket del proyecto LiveKit Cloud, por ejemplo el host asignado al proyecto.
- `LIVEKIT_API_KEY`: API key privada del proyecto.
- `LIVEKIT_API_SECRET`: API secret privado del proyecto.

### Cloudflare Stream

- `CLOUDFLARE_ACCOUNT_ID`
- `CLOUDFLARE_API_TOKEN`: permisos mínimos Stream Read y Stream Write en la cuenta Credi.
- `CLOUDFLARE_STREAM_WEBHOOK_SECRET`: secreto del destino de notificaciones.

No usar prefijos `NEXT_PUBLIC_` para ninguna de estas variables. No añadir sus valores a repositorios, issues, comentarios, artefactos, logs o conversaciones. Los tokens de participante LiveKit sí se entregan al navegador bajo sesión autenticada, pero tienen expiración y alcance de sala limitados. Las claves de cuenta y de ingestión nunca salen del servidor.

## SDK de navegador

Credi carga el SDK oficial `livekit-client` UMD desde una versión fijada del CDN y accede al namespace `LivekitClient`. El cliente usa `Room`, `room.connect()` y `room.localParticipant.enableCameraAndMicrophone()`. La política CSP permite el CDN del SDK, las conexiones seguras a `*.livekit.cloud` y la reproducción multimedia de Cloudflare.

## Webhooks de Cloudflare Stream

Endpoint:

`/api/live/cloudflare-webhook`

En Cloudflare Notifications:

1. Crear un destino Webhook con la URL del deployment Preview candidato.
2. Asociar el secreto a `CLOUDFLARE_STREAM_WEBHOOK_SECRET`.
3. Activar `live_input.connected`, `live_input.disconnected` y `live_input.errored`.
4. Ejecutar Save and Test.
5. Verificar que Credi asocia cada evento al `inputId` de la sala y que una firma inválida, caducada o un evento de otra entrada no modifica su estado.

La desconexión inicia la consulta de replay. Si el activo continúa en procesamiento, el Studio permite volver a sincronizarlo. Sólo se publica el replay cuando Cloudflare informa `readyToStream=true` y `status.state=ready`, y cuando la grabación pertenece al mismo Live Input y a la ventana temporal de la sesión.

## Reproducción y replay

- HLS es la reproducción principal de la sala.
- DASH se conserva como alternativa.
- Cloudflare Live Input usa grabación automática.
- El replay se enlaza desde la colección de vídeos del mismo `inputId`.
- Credi valida que el vídeo esté listo, que el `videoId` corresponda a esa entrada y que `createdAt` encaje con la ventana de transmisión.
- Las URLs de reproducción pueden ser públicas; las claves de ingestión son privadas y nunca se guardan en la fila de la sala.

## Diagnóstico y recuperación

- **Diagnóstico:** consultar el estado del Live Input, si está habilitado, la disponibilidad de HLS/DASH, el modo de grabación y el identificador/estado de LiveKit Egress.
- **Recuperar entrada:** habilitar de nuevo el Live Input si Cloudflare lo dejó deshabilitado. La recuperación no inicia por sí sola una publicación.
- **Reintentar publicación:** conectar nuevamente el propietario a LiveKit y comenzar una nueva salida Egress sólo cuando no exista otra salida activa.
- **Finalizar:** detener Egress primero; después deshabilitar Cloudflare Input y sincronizar el replay cuando esté listo.
- No interpretar la respuesta de creación de un Live Input, un token LiveKit o un build verde como prueba de transmisión completa.

## Release y certificación

El checklist obligatorio está en [`docs/CREDI_LIVE_RELEASE_CHECKLIST.md`](./CREDI_LIVE_RELEASE_CHECKLIST.md). La validación se realiza en un único deployment Preview con un propietario de prueba autenticado y dos espectadores independientes.

**Estado:** NO CERTIFICADO hasta verificar una publicación real desde navegador a LiveKit, Egress activo hacia el Input correcto de Cloudflare, webhook real, reproducción HLS/DASH desde dos espectadores, desconexión/reconexión, cierre y replay oficial asociado al mismo `inputId`, `videoId` y ventana temporal.

Los resultados previos de integración Cloudflare no demostraron todavía una emisión completa. Debe volver a verificarse que el token de cuenta tenga Stream Read/Write y que la cuenta tenga Stream habilitado. LiveKit también debe tener sus tres variables privadas disponibles en Preview. No se debe promover esta rama a Production hasta cerrar el checklist y conservar evidencia sin secretos.
