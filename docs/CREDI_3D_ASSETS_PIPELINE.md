# Credi Spatial Pipeline

## Visor 3D
- GLB/GLTF binario con Three.js y GLTFLoader.
- Iluminación de entorno (RoomEnvironment/PMREM), hemisférica, direccional y de relleno.
- Lectura de texturas/materiales PBR guardados dentro del GLB.
- Soporte del loader para extensiones Draco/KTX2; las entradas de IA se normalizan a JPEG y la geometría se remalla con un objetivo inicial de 50.000 polígonos para equilibrar detalle y descarga móvil.
- DRACO y KTX2 activados para modelos comprimidos.
- Animación limitada a 30 FPS, resolución WebGL limitada por dispositivo y renderizado solo mientras el visor está visible.
- Limpieza de geometrías, materiales, texturas, loaders y contexto al desmontar el visor.

## Entrada de activos
1. GLB manual: carga del vendedor en el bucket `product-spatial` (50 MB).
2. Foto: petición asíncrona Meshy Image-to-3D con el selector de modelo documentado `latest`, GLB, texturas PBR, limpieza de iluminación de origen y remallado para web.
3. Varias vistas: Meshy Multi-Image-to-3D; hasta cuatro vistas de un mismo objeto.
4. Vídeo: se extraen cuatro fotogramas JPEG en el navegador y se envían como vistas múltiples. El vídeo debe mostrar el objeto desde distintos ángulos; no se envía un MP4 directamente al servicio 3D.
5. Texto: Meshy Text-to-3D crea una malla preliminar mediante `POST /openapi/v2/text-to-3d` con `mode: "preview"`, `prompt`, `should_remesh: false` y salida GLB. Credi registra el ID y consulta la tarea de forma asíncrona.
6. Refinamiento: cuando la vista preliminar termina, solo el propietario puede solicitar `mode: "refine"` con `preview_task_id`, `enable_pbr: true` y salida GLB. El estado intermedio `text-refine-creating` evita que solicitudes simultáneas creen dos refinamientos para la misma vista.
7. Profundidad: Depth Anything V2 produce un mapa PNG relativo. El mapa se guarda en Supabase y se aplica con un shader de paralaje.

## Variables de entorno
- `MESHY_API_KEY`: secreto de servidor para generar modelos. No se expone al navegador. Credi requiere la misma clave para Image-to-3D y Text-to-3D; el flujo textual usa el endpoint oficial `/openapi/v2/text-to-3d`.
- `CREDI_DEPTH_PROVIDER_URL`: HTTPS del servicio `credi-depth-estimator`, terminado en `/depth`.
- `CREDI_DEPTH_PROVIDER_TOKEN`: secreto compartido entre Next.js y el estimador.
- `DEPTH_SERVICE_TOKEN`: mismo secreto, solo en el despliegue privado del estimador.
- `DEPTH_MODEL_ID`: opcional; por defecto Depth Anything V2 Small.

## Configuración de Supabase
Aplicar primero `supabase/migrations/20261130123250_credi_spatial_assets.sql` en un entorno aislado con respaldo verificado. La migración de texto `supabase/migrations/20261201110000_credi_spatial_text_to_3d.sql` amplía el origen de los activos para registrar preview, refinamiento y su estado de reserva. No aplicar migraciones remotas sin cerrar el respaldo y reconciliar la historia de Supabase. Desplegar además la Edge Function `media-upload` modificada.

## Seguridad
- Solo el propietario/vendedor del producto puede iniciar generación o adjuntar GLB.
- Las descargas de Meshy se restringen a hosts oficiales y se validan por firma GLB antes de importarse.
- Los activos públicos aparecen únicamente cuando la ficha está activa y la generación terminó correctamente.
- Las claves de IA permanecen en variables privadas del servidor.

## Límites
- Una sola foto puede inferir la parte no visible del objeto; la geometría no es una medición ni una réplica certificada. Para modelos fieles se recomienda capturar varias vistas bien iluminadas.
- Los mapas monoculares son profundidad relativa, no profundidad métrica.
- Las tareas Meshy usan los créditos y límites del plan del proveedor. El vendedor debe activar la generación desde texto o imágenes conscientemente; el refinamiento PBR es una segunda tarea y puede consumir créditos adicionales.
- `art_style` no se envía desde Credi: la documentación actual de Text-to-3D centra la solicitud en `mode`, `prompt` y los parámetros de modelo compatibles.
- El estimador es un contenedor que se debe desplegar en un servicio compatible con HTTPS y memoria suficiente. El modelo se precarga antes de que el servicio declare estado saludable. El Dockerfile está en `services/credi-depth-estimator`.
- El acceso real a Meshy y al estimador no se puede certificar hasta introducir los secretos en Vercel Preview y desplegar el estimador.

## Certificación de dispositivos
No se declara certificación de GPU/FPS sin ejecutar sobre teléfonos físicos. Objetivos de aceptación sugeridos: al menos 30 FPS sostenidos en un teléfono medio para un GLB de hasta 50 MB; renderizado detenido cuando el visor sale de pantalla; sin más de un contexto WebGL simultáneo por ficha; fallback fotográfico si WebGL falla; probar Chrome Android y Safari iOS, permiso de movimiento denegado y `prefers-reduced-motion`.
