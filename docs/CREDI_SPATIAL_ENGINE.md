# Credi Spatial Engine

## Objetivo

Capa transversal de profundidad 2.5D progresiva para portal, tarjetas de producto y superficies de contenido. Utiliza transformaciones CSS aceleradas por GPU, reflejo radial contextual, movimiento de puntero y orientación del dispositivo bajo permiso explícito.

## Alcance de esta entrega

- Motor compartido montado desde el layout raíz.
- Detección de superficies mediante atributos y selectores de componentes existentes.
- Activación por visibilidad con IntersectionObserver y limpieza de efectos fuera de pantalla.
- Movimiento de puntero limitado a tarjetas visibles y puntero fino.
- Orientación del dispositivo únicamente después de una acción explícita del usuario.
- Respeto de `prefers-reduced-motion`.
- Sin dependencias gráficas nuevas ni escenas WebGL permanentes en cada tarjeta.
- ProductCard marcado como superficie espacial.

## Límites honestos

Esta fase entrega profundidad visual 2.5D y una infraestructura preparada para ampliar activos. No genera modelos GLB, mapas monoculares de profundidad ni un visor Three.js: esas capacidades requieren un pipeline de activos/modelos y pruebas de GPU/dispositivo. No se debe etiquetar una fotografía como modelo 3D real.

## Validación requerida

1. Ejecutar lint, TypeScript, pruebas y build en CI.
2. Probar Chrome/Edge, Safari iOS y Chrome Android.
3. Verificar permiso de orientación, rechazo de permiso y movimiento reducido.
4. Medir memoria, FPS y desplazamiento en teléfonos de gama baja y media.
5. Confirmar que el feed virtualizado no conserva observadores sobre tarjetas desmontadas.
