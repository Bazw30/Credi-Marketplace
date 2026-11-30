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
5. Profundidad: Depth Anything V2 produce un mapa PNG relativo. El mapa se guarda en Supabase y se aplica con un shader de paralaje.

## Variables de entorno
- `MESHY_API_KEY`: secreto de servidor para generar modelos. No se expone al navegador.
- `CREDI_DEPTH_PROVIDER_URL`: HTTPS del servicio `credi-depth-estimator`, terminado en `/depth`.
- `CREDI_DEPTH_PROVIDER_TOKEN`: secreto compartido entre Next.js y el estimador.
- `DEPTH_SERVICE_TOKEN`: mismo secreto, solo en el despliegue privado del estimador.
- `DEPTH_MODEL_ID`: opcional; por defecto Depth Anything V2 Small.

## Configuración de Supabase
Aplicar `supabase/migrations/20261130123250_credi_spatial_assets.sql` en Preview antes de probar. Esta migración crea el registro de activos, RLS de vendedor y bucket público de visualización con permisos de escritura acotados por carpeta de usuario. Desplegar además la Edge Function `media-upload` modificada.

## Seguridad
- Solo el propietario/vendedor del producto puede iniciar generación o adjuntar GLB.
- Las descargas de Meshy se restringen a hosts oficiales y se validan por firma GLB antes de importarse.
- Los activos públicos aparecen únicamente cuando la ficha está activa y la generación terminó correctamente.
- Las claves de IA permanecen en variables privadas del servidor.

## Límites
- Una sola foto puede inferir la parte no visible del objeto; la geometría no es una medición ni una réplica certificada. Para modelos fieles se recomienda capturar varias vistas bien iluminadas.
- Los mapas monoculares son profundidad relativa, no profundidad métrica.
- La tarea Meshy usa créditos/plan del proveedor. El vendedor debe activar esa opción conscientemente.
- El estimador es un contenedor que se debe desplegar en un servicio compatible con HTTPS y memoria suficiente. El modelo se precarga antes de que el servicio declare estado saludable. El Dockerfile está en `services/credi-depth-estimator`.
- El acceso real a Meshy y al estimador no se puede certificar hasta introducir los secretos en Vercel Preview y desplegar el estimador.

## Certificación de dispositivos
No se declara certificación de GPU/FPS sin ejecutar sobre teléfonos físicos. Objetivos de aceptación sugeridos: al menos 30 FPS sostenidos en un teléfono medio para un GLB de hasta 50 MB; renderizado detenido cuando el visor sale de pantalla; sin más de un contexto WebGL simultáneo por ficha; fallback fotográfico si WebGL falla; probar Chrome Android y Safari iOS, permiso de movimiento denegado y `prefers-reduced-motion`.
