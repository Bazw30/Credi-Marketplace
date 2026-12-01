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

type CommissionLedgerEntry = {
  order_id: string | null
  currency: string
  gross_amount: number | string
  commission_amount: number | string
  status: 'pending' | 'approved' | 'paid' | 'cancelled' | 'reversed'
}

type Totals = { sales: number; pendingCommission: number; approvedCommission: number; paidCommission: number; reversedCommission: number }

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
  const rows: CommissionLedgerEntry[] = []
  const pageSize = 500
  const maxRows = 10_000
  for (let start = 0; start < maxRows; start += pageSize) {
    const { data, error } = await admin.from('affiliate_commission_ledger')
      .select('order_id,currency,gross_amount,commission_amount,status')
      .eq('affiliate_id', affiliate.id).order('created_at', { ascending: false }).order('id', { ascending: true })
      .range(start, start + pageSize - 1)
    if (error) return json({ error: 'COMMISSION_LEDGER_LOOKUP_FAILED' }, 503)
    rows.push(...((data ?? []) as CommissionLedgerEntry[]))
    if (!data || data.length < pageSize) break
  }

  const byCurrency: Record<string, Totals> = {}
  const allOrders = new Set<string>()
  const completedOrders = new Set<string>()
  const pendingOrders = new Set<string>()
  let unpricedEntries = 0

  for (const row of rows) {
    if (row.order_id) {
      allOrders.add(row.order_id)
      if (row.status === 'approved' || row.status === 'paid') completedOrders.add(row.order_id)
      if (row.status === 'pending') pendingOrders.add(row.order_id)
    }
    const currency = String(row.currency ?? '').toUpperCase()
    if (!/^[A-Z]{3}$/.test(currency)) { unpricedEntries += 1; continue }
    const totals = byCurrency[currency] ??= { sales: 0, pendingCommission: 0, approvedCommission: 0, paidCommission: 0, reversedCommission: 0 }
    const gross = Number(row.gross_amount)
    const commission = Number(row.commission_amount)
    if (!Number.isFinite(gross) || !Number.isFinite(commission)) continue
    if (row.status === 'approved' || row.status === 'paid') totals.sales += gross
    if (row.status === 'pending') totals.pendingCommission += commission
    if (row.status === 'approved') totals.approvedCommission += commission
    if (row.status === 'paid') totals.paidCommission += commission
    if (row.status === 'reversed') totals.reversedCommission += commission
  }

  return json({
    affiliate: { id: affiliate.id, code: affiliate.code, commission_rate: Number(affiliate.commission_rate ?? 0) },
    stats: {
      totalReferrals: allOrders.size,
      completedReferrals: completedOrders.size,
      pendingReferrals: pendingOrders.size,
      byCurrency,
      unpricedEntries,
    },
    source: 'affiliate_commission_ledger',
    reconciliation: 'pending_wallet_and_settlement_reconciliation',
    truncated: rows.length >= maxRows,
  })
}
