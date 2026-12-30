import type { Database } from '@/lib/database.types'
import { getPeriodRange, type PeriodFilter } from '@/lib/dateRange'
import { supabase } from '@/lib/supabase'

type MovementType = Database['public']['Enums']['movement_type']
export type TypeTotal = { type: MovementType; in: number; out: number }

const PAGE = 1000

/** Unidades por tipo no período selecionado (fuso America/Recife). Ignora canceladas. */
export async function movementTotals(period: PeriodFilter): Promise<TypeTotal[]> {
  const range = getPeriodRange(period)
  const totals = new Map<MovementType, TypeTotal>()

  // a API limita cada resposta, então lê em páginas
  for (let from = 0; ; ) {
    let query = supabase
      .from('stock_movements')
      .select('type, direction, quantity')
      .is('canceled_at', null)
    if (range) {
      query = query.gte('created_at', range.from)
      if (range.to) query = query.lt('created_at', range.to)
    }
    const { data, error } = await query
      .order('id')
      .range(from, from + PAGE - 1)
    if (error) throw error
    if (data.length === 0) break
    for (const m of data) {
      const t = totals.get(m.type) ?? { type: m.type, in: 0, out: 0 }
      t[m.direction] += m.quantity
      totals.set(m.type, t)
    }
    from += data.length
  }
  return [...totals.values()]
}

/** Valor do estoque atual dos produtos ativos, a preço de compra. */
export async function stockValue(): Promise<number> {
  let cents = 0
  for (let from = 0; ; ) {
    const { data, error } = await supabase
      .from('products')
      .select('current_stock, purchase_price')
      .eq('ativo', true)
      .order('id')
      .range(from, from + PAGE - 1)
    if (error) throw error
    if (data.length === 0) break
    for (const p of data) cents += p.current_stock * Math.round(p.purchase_price * 100)
    from += data.length
  }
  return cents / 100
}
