# Credi Depth Estimator

Servicio auxiliar autenticado para producir mapas monoculares de profundidad desde una fotografía.

## Contrato HTTP
- `GET /health`: disponibilidad del servicio y nombre del modelo.
- `POST /depth`: cuerpo binario JPEG, PNG o WebP; responde PNG en escala de grises.
- Cabecera obligatoria: `Authorization: Bearer $DEPTH_SERVICE_TOKEN`.
- El mapa codifica profundidad relativa, no distancia métrica.

## Variables del servicio
- `DEPTH_SERVICE_TOKEN`: secreto aleatorio compartido con el backend de Credi.
- `DEPTH_MODEL_ID`: opcional; por defecto `depth-anything/Depth-Anything-V2-Small-hf`.

## Despliegue
Construye esta carpeta con su Dockerfile en un servicio privado compatible con contenedores y GPU/CPU. El proceso descarga y calienta el modelo durante el arranque; `/health` solo responde cuando la carga del estimador terminó. Expón HTTPS en `/depth`, mantén los pesos cacheados en disco y asigna memoria suficiente para PyTorch.

Configura únicamente en Vercel Preview:
- `CREDI_DEPTH_PROVIDER_URL=https://tu-host-privado.example/depth`
- `CREDI_DEPTH_PROVIDER_TOKEN` con el mismo secreto.

Configura `DEPTH_SERVICE_TOKEN` en el entorno del estimador. No incluyas ninguna de estas claves en el código de cliente ni en el repositorio.

## Alcance
Depth Anything V2 produce estimaciones monoculares relativas. No convierte una fotografía en una geometría 3D métrica; el mapa se utiliza para un efecto de paralaje 2.5D.
