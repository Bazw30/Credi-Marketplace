# Credi LIVE — arquitectura de transporte LiveKit

## Topología

Credi LIVE utiliza una única sala LiveKit por sesión. Hay tres caminos de publicación:

1. **Aplicación móvil — WebRTC/TWCC:** `POST /api/live/transport` con `mode: "mobile"` emite un token de publicación de sala. El panel actual valida el flujo en navegador móvil/PWA. Un cliente iOS/Android nativo puede consumir el mismo contrato con el SDK nativo, pero no existe todavía un proyecto iOS/Android en este repositorio. LiveKit usa TWCC/control de congestión en la negociación WebRTC; simulcast y la recuperación ICE son gestionados por el SDK.
2. **PC / Electron — WebRTC:** `mode: "desktop"` emite un token de publicación para la sala. El panel existente prueba la ruta WebRTC en el navegador de escritorio. Un renderer Electron puede reutilizar el mismo endpoint y `livekit-client`, sin pasar por RTMPS; sin embargo, el binario/paquete Electron todavía no está incluido ni certificado en este repositorio. El secreto de API nunca llega al renderer.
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

En el campo **Signing API key**, seleccionar exactamente la API key cuyo identificador coincide con `LIVEKIT_API_KEY` en Vercel; el servidor valida la firma con ese par `LIVEKIT_API_KEY` / `LIVEKIT_API_SECRET`. Si se usa otra clave de firma, el webhook será rechazado.

Suscribir al menos los eventos `ingress_started`, `ingress_ended`, `track_published`, `participant_left`, `participant_connection_aborted` y `room_finished`. El endpoint verifica el JWT/firma y el hash del cuerpo mediante `WebhookReceiver`, luego actualiza la sala con un cliente Supabase administrativo. No se acepta el estado LIVE desde el navegador.

## Estado de la sala

- Nueva sesión: `scheduled` / esperando fuente.
- OBS: `ingress_started` válido para el Ingress asociado activa LIVE.
- Móvil o PC: `track_published` del identity de host asociado activa LIVE.
- OBS: `ingress_ended` del Ingress asociado cambia el estado a `awaiting-source` para permitir una reconexión; no se considera por sí solo un cierre definitivo.
- `participant_left` o `participant_connection_aborted` del anfitrión también deja la sala recuperable.
- `room_finished` finaliza definitivamente la sesión LiveKit correspondiente.
- La acción Finalizar/Cancelar de Credi elimina la sala LiveKit, desconecta participantes y elimina el Ingress WHIP asociado; el webhook descarta eventos tardíos si la sala ya está finalizada.

La desconexión temporal del publicador WebRTC no finaliza por sí sola la sala; evita falsos cierres durante la recuperación ICE.

## OBS

En OBS:

1. Abrir **Settings → Stream**.
2. Seleccionar **Service: WHIP**.
3. Pegar el servidor WHIP de Credi en **Server** y la clave temporal en **Bearer Token**.
4. En **Settings → Advanced → Network**, activar **Dynamically change bitrate to manage congestion (Beta)** si está disponible en la versión instalada.
5. Iniciar la emisión y comprobar que el Ingress quede en estado publishing.

OBS documenta el ajuste de bitrate dinámico como una medida que baja el bitrate cuando la conexión de subida no puede sostenerlo; no sustituye una conexión estable. En esta arquitectura Credi habilita `enableTranscoding: true` en LiveKit Ingress, por lo que LiveKit genera las capas simulcast para espectadores. Se mantiene la entrada WHIP simple y se evita depender de una función de multitrack simulcast de OBS para producir esas capas. Credi no puede activar el ajuste interno de OBS desde la aplicación.

Credi ofrece una acción autenticada para eliminar el Ingress anterior y rotar la clave si se expone.

## Seguridad y límites

- Los tokens WebRTC se generan en el servidor, ligados a una sala e identidad y con caducidad.
- El endpoint de transporte y las rutas de sala exigen sesión Supabase autenticada y controles de cuenta. El navegador usa cookies HttpOnly + same-origin; clientes iOS/Android/Electron pueden usar `Authorization: Bearer <Supabase access token>` validado en el servidor.
- Las solicitudes de transporte aplican rate limit. Los tokens LiveKit se limitan a la sala y a los permisos necesarios.
- Los datos de acceso WHIP se recuperan/provisionan desde el backend y no se guardan en Supabase.
- El endpoint antiguo `/api/live/stream` queda retirado (410); el webhook Cloudflare legado permanece separado para conservar compatibilidad de sesiones históricas/replays existentes.
- La creación de salas marca `record_replay: false` mientras no exista destino de grabación LiveKit Egress configurado. No se debe prometer replay de sesiones nuevas. El pipeline de grabación/reproducción requiere credenciales privadas de almacenamiento, configuración Egress, webhooks de finalización y pruebas de reproducción antes de activarse.

## Alcance de clientes nativos y grabación

El endpoint de token ya está separado del cliente web para permitir clientes LiveKit nativos. La aplicación iOS/Android y el binario Electron requieren proyectos/targets propios y pruebas en dispositivos/entornos reales; su ausencia no se presenta como entrega completada. El panel web de esta rama es una implementación verificable del mismo contrato backend.

La grabación Egress permanece desactivada en salas nuevas hasta disponer de un destino de almacenamiento y completar su ciclo de vida. Los LIVE ya históricos de Cloudflare conservan su webhook separado; no se eliminan sus metadatos ni sus replays históricos.

## Contrato para clientes nativos

Los clientes nativos usan su sesión Supabase existente, nunca las claves maestras LiveKit:

```http
POST /api/live/transport
Authorization: Bearer <SUPABASE_ACCESS_TOKEN>
Content-Type: application/json

{"roomId":"<UUID_DE_LA_SALA>","mode":"mobile"}
```

Para PC/Electron se usa `"mode":"desktop"`; para visualizar una sala activa, `"mode":"viewer"`. El backend valida el access token Supabase con Auth, comprueba el estado de seguridad/cuenta y emite un JWT LiveKit con los grants mínimos. No enviar `LIVEKIT_API_KEY` ni `LIVEKIT_API_SECRET` desde ningún cliente.

Para cerrar una sesión, el anfitrión llama `PATCH /api/live` con su mismo bearer token y `{"roomId":"<UUID>","action":"end"}`. Credi elimina la sala LiveKit y el Ingress WHIP asociados antes de confirmar el estado final.
