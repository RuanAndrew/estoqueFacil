import type { Database } from '@/lib/database.types'
import { supabase } from '@/lib/supabase'

type MovementType = Database['public']['Enums']['movement_type']
export type TypeTotal = { type: MovementType; in: number; out: number }

const PAGE = 1000

/** Unidades por tipo nos últimos `days` dias (1 = hoje). Ignora canceladas. */
export async function movementTotals(days: number): Promise<TypeTotal[]> {
  const since = new Date()
  since.setHours(0, 0, 0, 0)
  since.setDate(since.getDate() - (days - 1))
  const totals = new Map<MovementType, TypeTotal>()

  // a API limita cada resposta, então lê em páginas
  for (let from = 0; ; ) {
    const { data, error } = await supabase
      .from('stock_movements')
      .select('type, direction, quantity')
      .is('canceled_at', null)
      .gte('created_at', since.toISOString())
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
