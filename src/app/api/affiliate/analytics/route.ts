import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { distributedRateLimit } from '@/lib/security/rate-limit'
import { requireApiAccountAccess } from '@/lib/auth/api-account-access'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

function json(data: unknown, status = 200) {
  return NextResponse.json(data, { status, headers: { 'Cache-Control': 'no-store' } })
}

type Attribution = {
  order_id: string | null
  commission_base: number | string
  commission_amount: number | string
  status: string
}

type Totals = { sales: number; pendingCommission: number; paidCommission: number; reversedCommission: number }

export async function GET() {
  const supabase = await createClient()
  const { data: auth, error: authError } = await supabase.auth.getUser()
  if (authError || !auth.user) return json({ error: 'UNAUTHENTICATED' }, 401)

  const access = await requireApiAccountAccess(supabase, auth.user.id)
  if (!access.ok) return json({ error: access.code }, access.status)

  const limit = await distributedRateLimit(supabase, `affiliate-analytics:${auth.user.id}`, { limit: 60, windowMs: 60_000 })
  if (!limit.success) return json({ error: 'RATE_LIMITED' }, 429)

  const { data: affiliate, error: affiliateError } = await supabase
    .from('affiliates').select('id,code,commission_rate')
    .eq('user_id', auth.user.id).eq('is_active', true).maybeSingle()
  if (affiliateError) return json({ error: 'AFFILIATE_LOOKUP_FAILED' }, 500)
  if (!affiliate) return json({ affiliate: null, stats: null })

  const admin = createAdminClient()
  const rows: Attribution[] = []
  const pageSize = 500
  const maxRows = 10_000
  for (let start = 0; start < maxRows; start += pageSize) {
    const { data, error } = await admin.from('affiliate_attributions')
      .select('order_id,commission_base,commission_amount,status')
      .eq('affiliate_id', affiliate.id).order('created_at', { ascending: false })
      .range(start, start + pageSize - 1)
    if (error) return json({ error: 'ATTRIBUTION_LOOKUP_FAILED' }, 503)
    rows.push(...((data ?? []) as Attribution[]))
    if (!data || data.length < pageSize) break
  }

  const orderIds = [...new Set(rows.map((row) => row.order_id).filter((id): id is string => Boolean(id)))]
  const currencyByOrder = new Map<string, string>()
  for (let start = 0; start < orderIds.length; start += 500) {
    const { data, error } = await admin.from('orders').select('id,currency').in('id', orderIds.slice(start, start + 500))
    if (error) return json({ error: 'ORDER_CURRENCY_LOOKUP_FAILED' }, 503)
    for (const order of data ?? []) {
      const currency = String(order.currency ?? '').toUpperCase()
      if (/^[A-Z]{3}$/.test(currency)) currencyByOrder.set(order.id, currency)
    }
  }

  const byCurrency: Record<string, Totals> = {}
  let completedReferrals = 0
  let pendingReferrals = 0
  let unpricedAttributions = 0
  for (const row of rows) {
    if (row.status === 'approved' || row.status === 'paid') completedReferrals += 1
    if (row.status === 'pending') pendingReferrals += 1
    const currency = row.order_id ? currencyByOrder.get(row.order_id) : undefined
    if (!currency) { unpricedAttributions += 1; continue }
    const totals = byCurrency[currency] ??= { sales: 0, pendingCommission: 0, paidCommission: 0, reversedCommission: 0 }
    const base = Number(row.commission_base)
    const commission = Number(row.commission_amount)
    if (!Number.isFinite(base) || !Number.isFinite(commission)) continue
    if (row.status === 'approved' || row.status === 'paid') totals.sales += base
    if (row.status === 'pending' || row.status === 'approved') totals.pendingCommission += commission
    if (row.status === 'paid') totals.paidCommission += commission
    if (row.status === 'reversed') totals.reversedCommission += commission
  }

  return json({
    affiliate: { id: affiliate.id, code: affiliate.code, commission_rate: Number(affiliate.commission_rate ?? 0) },
    stats: { totalReferrals: rows.length, completedReferrals, pendingReferrals, byCurrency, unpricedAttributions },
    source: 'affiliate_attributions',
    reconciliation: 'pending_wallet_and_settlement_reconciliation',
    truncated: rows.length >= maxRows,
  })
}
