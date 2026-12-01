# Matriz SECURITY DEFINER pública — CREDI

Fecha: 1 de diciembre de 2026  
Producción: fusnmvmveqdzmzohhlzm  
Preview: yjxybhpubxhblfyfzlmk

## Resultado del catálogo

| Indicador | Producción | Preview |
|---|---:|---:|
| Funciones públicas SECURITY DEFINER con EXECUTE efectivo para authenticated | 6 | 19 |
| Anon con EXECUTE en ese conjunto | 0 | 0 |
| Service role con EXECUTE | 6 | 19 |

El CSV enumera las 19 firmas únicas, presencia en cada proyecto, configuración search_path, permisos efectivos anon/service_role y hash de definición. El linter de Supabase cuenta 6 en Producción y 19 en Preview, consistente con esta lectura.

## Diferencia entre proyectos

**Solo Preview (13 funciones):**
- `public.accept_negotiation(p_negotiation_id uuid, p_offer_id uuid)`
- `public.create_b2b_award(p_rfq_id uuid, p_quote_id uuid, p_buyer_id uuid, p_negotiation_id uuid)`
- `public.create_credichat_direct_conversation(p_target_user_id uuid, p_product_id uuid, p_order_id uuid, p_store_id uuid, p_b2b_product_id uuid, p_title text, p_metadata jsonb)`
- `public.credichat_mark_call_seen(p_call_id uuid)`
- `public.credichat_member_profile_ids(p_conversation_ids uuid[])`
- `public.credichat_record_call_status(p_call_id uuid, p_status text, p_reason text)`
- `public.ensure_my_credi_pin()`
- `public.get_credi_contact(p_identifier text)`
- `public.get_credi_contact_by_pin(p_credi_pin text)`
- `public.get_credi_operation_timeline(p_operation_id uuid)`
- `public.get_transaction_rating_targets(p_order_id uuid)`
- `public.set_my_credi_phone(p_phone text)`
- `public.wallet_transfer(p_to_user_id uuid, p_amount numeric, p_currency text, p_idempotency_key text)`

**Solo Producción (0 funciones):**
- Ninguna en el conjunto autenticado.

## Controles observados y alcance

- En las funciones públicas SECURITY DEFINER ejecutables por authenticated no se detectó EXECUTE anónimo.
- Las funciones añadidas en Preview representan contratos adicionales de chat, contactos/PIN, llamadas, B2B y transferencias; no asumir que sean innecesarias sin revisar consumidores, código y seguridad del cuerpo.
- Varias configuraciones muestran search_path vacío; otras funciones no accesibles a authenticated conservan search_path=public. La configuración por sí sola no certifica que las referencias del cuerpo sean seguras.
- Cada función debe revisarse por identidad de invocador (`auth.uid()`), ownership de todos los recursos, escalada de privilegios, validación de entradas, rate-limit, idempotencia, exposición de PII, atomicidad y pruebas negativas.
- No hacer REVOKE masivo: algunas funciones son públicas deliberadamente como wrappers y deben mantener compatibilidad mientras la autorización interna sea correcta.
- `wallet_refund_order` se revisó previamente como wrapper hacia `private.wallet_refund_order`; el helper privado valida auth/rol, límites, journal e idempotencia y no es ejecutable por anon/authenticated. El wrapper está en ambos proyectos con hash y ACL equivalentes, y sigue sujeto a pruebas E2E financieras.

## Aceptación

La matriz es evidencia de catálogo y ACL, no una revisión completa de todos los cuerpos. Para cerrar la puerta:
1. revisar cada fila y su cuerpo SQL en los dos proyectos;
2. comparar con el archivo local de migración que la define;
3. confirmar que cada consumidor HTTP está autenticado y autorizado;
4. ejecutar tests positivos/negativos con dos usuarios y dos negocios;
5. correr advisors Supabase y guardar resultado;
6. preparar migración correctiva solo tras backup/restore test.

No se ejecutó ningún cambio remoto.
