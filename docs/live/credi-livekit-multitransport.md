# Credi LIVE — arquitectura de transporte LiveKit

## Topología

Credi LIVE utiliza una única sala LiveKit por sesión. Hay tres caminos de publicación:

1. **Aplicación móvil — WebRTC:** solicita un token de publicación a `POST /api/live/transport` con `mode: "mobile"`. El cliente nativo consume el SDK de LiveKit de su plataforma. Simulcast y recuperación ICE se gestionan en el SDK; TWCC/congestion control forma parte de la negociación WebRTC, no de un ajuste manual en Supabase.
2. **PC / Electron — WebRTC:** el cliente solicita `mode: "desktop"` y se conecta directamente al `LIVEKIT_URL` con el token de alcance limitado emitido por el backend. El secreto de API nunca llega al renderer.
3. **OBS — WHIP:** el host solicita `mode: "obs"`. Credi crea o recupera un Ingress WHIP ligado a la sala, con `enableTranscoding: true`; LiveKit genera capas simulcast para los espectadores. OBS recibe el endpoint y la clave en una respuesta `no-store`; la clave no se persiste en Supabase.

## Variables de entorno

Configurar exclusivamente como variables privadas de Vercel (Production y Preview):

- `LIVEKIT_URL` — URL segura `wss://...` del proyecto LiveKit Cloud.
- `LIVEKIT_API_KEY` — API key del proyecto.
- `LIVEKIT_API_SECRET` — API secret del proyecto.

No utilizar prefijos `NEXT_PUBLIC_`, no introducir credenciales en el código, ni añadir valores reales a `.env.example`.

## Webhook

Registrar en LiveKit Cloud el destino:

`https://credi-marketplace-afiliados.vercel.app/api/live/livekit-webhook`

Suscribir al menos los eventos `ingress_started`, `ingress_ended`, `track_published` y `room_finished`. El endpoint verifica el JWT/firma y el hash del cuerpo mediante `WebhookReceiver`, luego actualiza la sala con un cliente Supabase administrativo. No se acepta el estado LIVE desde el navegador.

## Estado de la sala

- Nueva sesión: `scheduled` / esperando fuente.
- OBS: `ingress_started` válido para el Ingress asociado activa LIVE.
- Móvil o PC: `track_published` del identity de host asociado activa LIVE.
- OBS: `ingress_ended` del Ingress asociado finaliza la sesión.
- `room_finished` finaliza la sesión LiveKit correspondiente.

La desconexión temporal del publicador WebRTC no finaliza por sí sola la sala; evita falsos cierres durante la recuperación ICE.

## OBS

Elegir WHIP como servicio de salida, copiar el servidor y la clave que muestra Credi, y habilitar el bitrate dinámico/control de congestión de OBS cuando esa opción esté disponible en la versión instalada. La clave WHIP debe mantenerse privada y regenerarse si se expone.

## Seguridad y límites

- Los tokens WebRTC se generan en el servidor, ligados a una sala e identidad y con caducidad.
- El endpoint de transporte exige sesión autenticada, controles de cuenta, validación same-origin y rate limit.
- Los datos de acceso WHIP se recuperan/provisionan desde el backend y no se guardan en Supabase.
- El endpoint antiguo `/api/live/stream` queda retirado (410); el webhook Cloudflare legado permanece separado para conservar compatibilidad de sesiones históricas/replays existentes.
- Esta sustitución del ingreso no configura por sí sola la grabación Egress ni el almacenamiento de nuevos replays. El pipeline de grabación/reproducción requiere una configuración de destino y pruebas independientes antes de certificar el replay de sesiones nuevas.
