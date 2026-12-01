import { NextResponse } from 'next/server'
import { createHash } from 'node:crypto'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { distributedRateLimit } from '@/lib/security/rate-limit'
import { getRequestIp } from '@/lib/security/auth'
import { isSameOrigin } from '@/lib/security/csrf'
import { isUUID } from '@/lib/validation/common'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

function json(data: unknown, status = 200) {
  return NextResponse.json(data, {
    status,
    headers: { 'Cache-Control': 'no-store' },
  })
}

function optionalText(value: unknown, maxLength = 200): string | null {
  if (typeof value !== 'string') return null
  const normalized = value.trim()
  return normalized ? normalized.slice(0, maxLength) : null
}

function getReferrerHost(request: Request): string | null {
  const value = request.headers.get('referer')
  if (!value) return null
  try {
    return new URL(value).hostname.slice(0, 255) || null
  } catch {
    return null
  }
}

export async function POST(request: Request) {
  const requestId = crypto.randomUUID()

  try {
    if (!isSameOrigin(request)) return json({ success: false, error: 'Origen no autorizado.', code: 'CSRF_VALIDATION_FAILED' }, 403)

    if (!(request.headers.get('content-type') ?? '').toLowerCase().includes('application/json')) {
      return json({ success: false, error: 'Content-Type debe ser application/json.', code: 'UNSUPPORTED_MEDIA_TYPE' }, 415)
    }

    let body: Record<string, unknown>
    try {
      const parsed: unknown = await request.json()
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        return json({ success: false, error: 'El cuerpo debe ser un objeto JSON.', code: 'INVALID_JSON' }, 400)
      }
      body = parsed as Record<string, unknown>
    } catch {
      return json({ success: false, error: 'El cuerpo no contiene JSON válido.', code: 'INVALID_JSON' }, 400)
    }

    const affiliateId = typeof body.affiliate_id === 'string' ? body.affiliate_id.trim() : ''
    const productId = typeof body.product_id === 'string' ? body.product_id.trim() : ''
    const code = optionalText(body.code, 64) ?? ''
    const productLinkCode = optionalText(body.product_link_code, 96) ?? ''
    const sessionId = typeof body.session_id === 'string' ? body.session_id.trim() : null
    const visitorId = typeof body.visitor_id === 'string' ? body.visitor_id.trim() : null
    const suppliedIdempotency = optionalText(body.idempotency_key, 128)
      ?? optionalText(request.headers.get('idempotency-key'), 128)
    const idempotencyKey = suppliedIdempotency ?? requestId

    if (affiliateId && !isUUID(affiliateId)) return json({ success: false, error: 'Referencia de afiliado inválida.', code: 'INVALID_AFFILIATE_ID' }, 400)
    if (productId && !isUUID(productId)) return json({ success: false, error: 'Producto afiliado inválido.', code: 'INVALID_PRODUCT_ID' }, 400)
    if (sessionId && !isUUID(sessionId)) return json({ success: false, error: 'Sesión de referencia inválida.', code: 'INVALID_SESSION_ID' }, 400)
    if (visitorId && !isUUID(visitorId)) return json({ success: false, error: 'Visitante inválido.', code: 'INVALID_VISITOR_ID' }, 400)
    if (!affiliateId && !code && !productLinkCode) return json({ success: false, error: 'Falta la referencia de afiliado.', code: 'AFFILIATE_REFERENCE_REQUIRED' }, 400)
    if (idempotencyKey.length < 8 || idempotencyKey.length > 128 || !/^[A-Za-z0-9._:-]+$/.test(idempotencyKey)) {
      return json({ success: false, error: 'Clave de idempotencia inválida.', code: 'INVALID_IDEMPOTENCY_KEY' }, 400)
    }

    const ipDigest = createHash('sha256').update(getRequestIp(request)).digest('hex').slice(0, 32)
    const admin = createAdminClient()
    const rate = await distributedRateLimit(admin, `affiliate-referral:${ipDigest}`, { limit: 90, windowMs: 60_000 })
    if (!rate.success) {
      return json({ success: false, error: 'Demasiadas solicitudes. Inténtalo más tarde.', code: 'RATE_LIMITED' }, 429)
    }

    let resolvedAffiliateId = affiliateId
    let resolvedProductId: string | null = productId || null
    let resolvedProductLinkId: string | null = null

    if (productLinkCode) {
      const { data: link, error } = await admin
        .from('affiliate_product_links')
        .select('id,affiliate_id,product_id,is_active')
        .eq('code', productLinkCode)
        .maybeSingle()
      if (error || !link?.is_active) return json({ success: false, error: 'Enlace de afiliado no válido.', code: 'AFFILIATE_LINK_NOT_FOUND' }, 404)
      if (productId && productId !== link.product_id) return json({ success: false, error: 'El enlace no corresponde al producto indicado.', code: 'AFFILIATE_PRODUCT_MISMATCH' }, 409)
      resolvedAffiliateId = link.affiliate_id
      resolvedProductId = link.product_id
      resolvedProductLinkId = link.id
    } else {
      if (!resolvedAffiliateId) {
        const { data: affiliate, error } = await admin
          .from('affiliates')
          .select('id')
          .eq('code', code)
          .eq('is_active', true)
          .maybeSingle()
        if (error || !affiliate) return json({ success: false, error: 'Código de afiliado no válido.', code: 'AFFILIATE_CODE_NOT_FOUND' }, 404)
        resolvedAffiliateId = affiliate.id
      }

      if (productId) {
        const { data: link, error } = await admin
          .from('affiliate_product_links')
          .select('id')
          .eq('affiliate_id', resolvedAffiliateId)
          .eq('product_id', productId)
          .eq('is_active', true)
          .maybeSingle()
        if (error || !link) return json({ success: false, error: 'El afiliado no tiene un enlace activo para este producto.', code: 'AFFILIATE_PRODUCT_LINK_NOT_FOUND' }, 404)
        resolvedProductLinkId = link.id
        resolvedProductId = productId
      }
    }

    const { data: affiliate, error: affiliateError } = await admin
      .from('affiliates')
      .select('id,is_active')
      .eq('id', resolvedAffiliateId)
      .eq('is_active', true)
      .maybeSingle()
    if (affiliateError || !affiliate) return json({ success: false, error: 'El afiliado no está activo.', code: 'AFFILIATE_NOT_ACTIVE' }, 404)

    if (resolvedProductLinkId && resolvedProductId) {
      const { data: product, error: productError } = await admin
        .from('products')
        .select('id,is_active')
        .eq('id', resolvedProductId)
        .maybeSingle()
      if (productError || !product?.is_active) {
        return json({ success: false, error: 'El producto vinculado ya no está disponible.', code: 'AFFILIATE_PRODUCT_NOT_ACTIVE' }, 409)
      }
    }

    let userId: string | null = null
    const userClient = await createClient()
    const { data: { user }, error: authError } = await userClient.auth.getUser()
    if (!authError && user) userId = user.id

    const landingPath = optionalText(body.landing_path, 2048)
    if (landingPath && (!landingPath.startsWith('/') || landingPath.startsWith('//'))) {
      return json({ success: false, error: 'La ruta de destino debe ser interna.', code: 'INVALID_LANDING_PATH' }, 400)
    }

    const { data, error } = await admin.rpc('record_affiliate_referral_event', {
      p_affiliate_id: resolvedAffiliateId,
      p_product_link_id: resolvedProductLinkId,
      p_session_id: sessionId,
      p_visitor_id: visitorId,
      p_user_id: userId,
      p_idempotency_key: idempotencyKey,
      p_utm_source: optionalText(body.utm_source),
      p_utm_medium: optionalText(body.utm_medium),
      p_utm_campaign: optionalText(body.utm_campaign),
      p_utm_content: optionalText(body.utm_content),
      p_utm_term: optionalText(body.utm_term),
      p_landing_path: landingPath,
      p_referrer_host: getReferrerHost(request),
    })

    if (error) {
      console.error(`[affiliate-referral:${requestId}] persistence failed`, error)
      return json({ success: false, error: 'No fue posible registrar la visita afiliada.', code: 'REFERRAL_EVENT_PERSIST_FAILED', requestId }, 500)
    }

    const result = Array.isArray(data) ? data[0] : data
    if (!result || typeof result.event_id !== 'string') {
      return json({ success: false, error: 'La respuesta de seguimiento no fue válida.', code: 'INVALID_REFERRAL_EVENT_RESPONSE', requestId }, 500)
    }

    return json({
      success: true,
      tracked: true,
      deduplicated: result.inserted === false,
      eventId: result.event_id,
      affiliateId: resolvedAffiliateId,
      productLinkId: resolvedProductLinkId,
      productClickCount: Number(result.product_click_count ?? 0),
      requestId,
    }, 201)
  } catch (error) {
    console.error(`[affiliate-referral:${requestId}]`, error)
    return json({ success: false, error: 'No fue posible registrar el evento afiliado.', code: 'AFFILIATE_REFERRAL_INTERNAL_ERROR', requestId }, 500)
  }
}
