# Credi LIVE — checklist de release y certificación real

**Estado inicial:** BLOQUEADO hasta completar una emisión real desde el Studio de Credi y verificar su replay oficial en un deployment Vercel Preview.

Este checklist distingue:

1. **Código implementado:** rutas autenticadas, sala LiveKit, generación del token de participante, salida Egress y administración del Live Input de Cloudflare.
2. **Pruebas automatizadas:** contratos y pruebas simuladas. No generan señal de vídeo real ni certifican cuenta, red o dispositivo.
3. **Certificación de extremo a extremo:** publicación real de cámara/micrófono desde Credi, Egress hacia Cloudflare, dos espectadores independientes, desconexión/reconexión y replay oficial.

Un CI verde, un token LiveKit, una sala creada o un Live Input provisionado no son por sí solos evidencia de transmisión completa.

---

## 1. Variables de Vercel Preview

Configurar exclusivamente en Preview:

- [ ] `LIVEKIT_URL`
- [ ] `LIVEKIT_API_KEY`
- [ ] `LIVEKIT_API_SECRET`
- [ ] `CLOUDFLARE_ACCOUNT_ID`
- [ ] `CLOUDFLARE_API_TOKEN`
- [ ] `CLOUDFLARE_STREAM_WEBHOOK_SECRET`

Validar que:

- [ ] Los valores LiveKit pertenecen al proyecto Credi correcto.
- [ ] El token Cloudflare tiene sólo los permisos Stream Read y Stream Write que necesita el adaptador.
- [ ] Cloudflare Stream está habilitado para la cuenta.
- [ ] Las variables están disponibles en un deployment Preview nuevo.
- [ ] Ningún secreto usa el prefijo `NEXT_PUBLIC_`.
- [ ] Production permanece sin cambios durante la certificación de esta rama.

No registrar valores, fragmentos de claves, cabeceras Authorization, tokens de participante, secretos de cuenta o claves privadas de ingestión en código, commits, issues, PR, capturas, logs, artefactos o conversaciones.

## 2. LiveKit Cloud

- [ ] Confirmar que `LIVEKIT_URL` es la URL WebSocket del proyecto.
- [ ] Verificar que API Key y API Secret están activos.
- [ ] Confirmar que el servicio Egress está disponible en el proyecto LiveKit Cloud.
- [ ] Verificar que el SDK web fijado se descarga correctamente y expone `window.LivekitClient`.
- [ ] Confirmar que CSP permite el CDN fijado y las conexiones seguras a LiveKit Cloud.
- [ ] Verificar que el token del propietario sólo permite publicar en la sala Credi correspondiente, tiene expiración corta y no contiene secretos de cuenta.
- [ ] Verificar que el token de servicio incluye `roomRecord` para usar Egress y que el secreto nunca llega al navegador.

## 3. Cloudflare Stream

- [ ] Verificar el token de cuenta de Cloudflare.
- [ ] Confirmar que se pueden listar Live Inputs.
- [ ] Crear un Live Input de Preview desde la API autenticada de Credi.
- [ ] Confirmar que la entrada tiene grabación automática activada.
- [ ] Confirmar que la respuesta del navegador no contiene RTMPS stream key, SRT passphrase ni otras credenciales de ingestión.
- [ ] Registrar el `roomId` y `inputId` en la evidencia privada de la ejecución.

La clave de ingestión de Cloudflare debe permanecer únicamente en el backend. LiveKit Egress la utiliza para conectarse al Live Input; el Studio no muestra ni copia esa clave.

## 4. Sala Credi y publicación desde navegador

- [ ] Crear una sala desde `/live` con un propietario autenticado.
- [ ] Confirmar que Credi persiste el propietario, el `roomId`, el `inputId` y el nombre determinista de la sala LiveKit.
- [ ] Pulsar **Iniciar emisión Credi LIVE** desde el navegador.
- [ ] Confirmar que el navegador obtiene el token LiveKit desde la API autenticada de Credi.
- [ ] Autorizar cámara y micrófono desde los permisos nativos del navegador.
- [ ] Confirmar que ambas pistas se publican en la sala LiveKit.
- [ ] Confirmar que la previsualización local corresponde a la pista de cámara publicada.
- [ ] Confirmar que el API de Credi inicia un único LiveKit Egress para esa sala.
- [ ] Confirmar que el estado de Egress queda persistido en la metadata no secreta de la sala.

No aprobar este paso a partir de una previsualización local. Debe existir una salida Egress activa que entregue señal al Live Input correcto.

## 5. Egress → Cloudflare Stream

- [ ] Confirmar que LiveKit Egress se inicia con el nombre de sala Credi correcto.
- [ ] Confirmar que Egress utiliza salida RTMP hacia el endpoint privado del Live Input Cloudflare.
- [ ] Confirmar que el backend no devuelve la URL completa de ingestión ni la clave al navegador.
- [ ] Confirmar que LiveKit reporta Egress en estado activo.
- [ ] Confirmar que Cloudflare detecta el Live Input conectado.
- [ ] Confirmar que HLS y DASH pertenecen a ese mismo Input.
- [ ] Confirmar que Credi recibe el webhook real `live_input.connected`.
- [ ] Confirmar que la sala cambia a `live` sólo después de la confirmación de Cloudflare.

## 6. Webhook Cloudflare

Endpoint:

`/api/live/cloudflare-webhook`

- [ ] Configurar un destino Webhook que apunte al deployment Preview candidato.
- [ ] Configurar el secreto compartido como `CLOUDFLARE_STREAM_WEBHOOK_SECRET`.
- [ ] Ejecutar Save and Test.
- [ ] Activar `live_input.connected`, `live_input.disconnected` y `live_input.errored`.
- [ ] Confirmar que el endpoint valida `cf-webhook-auth`.
- [ ] Verificar el contrato HMAC `Webhook-Signature` cuando aplique.
- [ ] Confirmar que firma inválida, firma caducada, payload inválido o evento de otro Input no modifican la sala.
- [ ] Confirmar que cada transición se asocia al mismo `inputId` que pertenece a la sala.

## 7. Dos espectadores independientes

- [ ] Abrir HLS o el reproductor oficial de Cloudflare desde un primer navegador/dispositivo.
- [ ] Abrir la misma sesión desde un segundo navegador/dispositivo independiente.
- [ ] Confirmar que ambos reciben y decodifican vídeo real.
- [ ] Confirmar recuperación satisfactoria de manifiestos HLS y DASH.
- [ ] Registrar tiempos UTC y resultado de cada espectador.
- [ ] No reutilizar el mismo navegador o sesión para representar dos espectadores.

La prueba de dos espectadores debe demostrar contenido decodificado, no sólo que la URL responde HTTP 200.

## 8. Desconexión y reconexión

- [ ] Detener Egress desde Credi Studio y confirmar que LiveKit lo detiene.
- [ ] Confirmar que Cloudflare emite `live_input.disconnected`.
- [ ] Confirmar que Credi registra la transición y deja de presentar la sala como LIVE.
- [ ] Volver a conectar el propietario a LiveKit y publicar cámara/micrófono de nuevo.
- [ ] Iniciar una nueva salida Egress sin duplicar la salida previa.
- [ ] Confirmar que Cloudflare vuelve a recibir señal y emite `live_input.connected`.
- [ ] Confirmar que Credi actualiza la misma sala, sin crear una segunda.
- [ ] Finalizar la emisión mediante Credi y confirmar que Egress se detiene antes de deshabilitar el Input.

La secuencia mínima debe demostrar:

`connected → disconnected → connected → disconnected`

Cada transición debe tener timestamp UTC, origen y el mismo `inputId`.

## 9. Replay verificable

- [ ] Esperar a que Cloudflare termine el procesamiento de la grabación automática.
- [ ] Consultar vídeos desde la colección del mismo `inputId`.
- [ ] Reintentar la sincronización hasta que Cloudflare informe `readyToStream=true` y `status.state=ready`.
- [ ] Confirmar el `videoId` oficial.
- [ ] Confirmar que `createdAt` corresponde a la ventana UTC de esta sesión, incluida la reconexión.
- [ ] Confirmar que HLS y DASH contienen el mismo `videoId`.
- [ ] Recuperar los manifiestos con HTTP satisfactorio.
- [ ] Reproducir el replay desde los dos espectadores independientes.
- [ ] Confirmar que Credi enlaza la grabación a la sala correcta y no a otra emisión.

No aceptar una grabación anterior, otro Input, un enlace genérico o un replay sin relación temporal demostrada.

## 10. Evidencia y artefacto

El workflow manual `Credi LIVE Preview E2E` debe generar `live-release-evidence.json` sólo si la prueba termina correctamente. Incluir:

- [ ] Commit candidato y deployment Preview.
- [ ] `roomId`, `inputId`, `livekitRoomName` y `egressId`.
- [ ] Estado de conexión de LiveKit y Egress.
- [ ] Eventos `connected`, `disconnected`, reconexión y cierre final con UTC.
- [ ] `started_at`, inicio de reconexión y `ended_at`.
- [ ] `videoId`, `replay.createdAt`, HLS y DASH oficiales.
- [ ] Resultado de reproducción decodificada del espectador 1 y el espectador 2.
- [ ] Estado final de la sala y del replay.

El artefacto no puede contener API keys, API secrets, token de participante, clave de ingestión, cabeceras de autenticación, cookies ni archivos de sesión.

## 11. Runner y aprobación

- [ ] Ejecutar el workflow manual **Credi LIVE Preview E2E** contra un único deployment Preview.
- [ ] Utilizar un runner privado para la sesión autenticada del propietario, con el archivo local protegido.
- [ ] Confirmar que el workflow rechaza cualquier URL de Production durante esta fase.
- [ ] Revisar el artefacto de evidencia sin secretos.
- [ ] Mantener el PR en borrador/no fusionable mientras falte alguna prueba de extremo a extremo.
- [ ] Después de aprobar Preview, preparar una verificación separada de Production con backups, ventana de cambio, observabilidad y rollback.

**Criterio de cierre:** publicación real desde navegador a LiveKit + Egress activo hacia el Live Input correcto + webhook Cloudflare real + dos espectadores HLS/DASH con vídeo decodificado + desconexión/reconexión + cierre + replay oficial asociado a la misma sala, Input, vídeo y ventana temporal.

**No es criterio de cierre:** CI verde, build correcto, mock de webhook, sala creada, token generado, Live Input provisionado o mera presencia de una URL de playback.

---

## Registro de ejecución

Completar sólo con identificadores operativos no secretos y timestamps. No pegar valores de autenticación.

| Evidencia | Resultado |
| --- | --- |
| Commit candidato | Pendiente |
| Deployment Preview | Pendiente |
| Room ID | Pendiente |
| LiveKit Room | Pendiente |
| Cloudflare Input ID | Pendiente |
| Egress ID | Pendiente |
| Connected UTC | Pendiente |
| Disconnected UTC | Pendiente |
| Reconnected UTC | Pendiente |
| Final disconnected UTC | Pendiente |
| Video ID | Pendiente |
| Replay ready UTC | Pendiente |
| Viewer 1 | Pendiente |
| Viewer 2 | Pendiente |
| CI commit final | Pendiente |
| Artefacto | Pendiente |
| Responsable / fecha | Pendiente |
