import type { Database } from '@/lib/database.types'
import { getPeriodRange, type PeriodFilter } from '@/lib/dateRange'
import { supabase } from '@/lib/supabase'

type Enums = Database['public']['Enums']
export type MovementType = Exclude<Enums['movement_type'], 'initial_balance'>
export type Direction = Enums['movement_direction']

export const TYPE_LABEL: Record<Enums['movement_type'], string> = {
  initial_balance: 'Saldo inicial',
  purchase: 'Compra',
  sale: 'Venda',
  loss: 'Perda/avaria',
  customer_return: 'Devolução de cliente',
  supplier_return: 'Devolução ao fornecedor',
  adjustment: 'Ajuste',
  other: 'Outro',
}

export async function registerMovement(v: {
  productId: string
  type: MovementType
  quantity: number
  direction?: Direction
  description?: string
  /** mesmo valor em uma nova tentativa: o banco não grava duas vezes */
  requestId: string
}) {
  const args = {
    p_product_id: v.productId,
    p_type: v.type,
    p_quantity: v.quantity,
    p_direction: v.direction,
    p_description: v.description,
    p_request_id: v.requestId,
  }
  // o cast dispensa regenerar database.types.ts só por causa do parâmetro novo
  const { data, error } = await supabase.rpc(
    'register_movement',
    args as Database['public']['Functions']['register_movement']['Args']
  )
  if (error) throw error
  return data
}

export type MovementFilters = {
  period: PeriodFilter
  direction: Direction | null
  search: string
}

export async function listMovements(filters: MovementFilters, from: number, size: number) {
  let query = supabase
    .from('stock_movements')
    .select('*, products!inner(nome)')
    .is('transaction_item_id', null)
  const range = getPeriodRange(filters.period)
  if (range) {
    query = query.gte('created_at', range.from)
    if (range.to) query = query.lt('created_at', range.to)
  }
  if (filters.direction) query = query.eq('direction', filters.direction)
  if (filters.search) {
    // % e _ digitados pelo usuário são texto comum, não curingas
    query = query.ilike('products.nome', `%${filters.search.replace(/[\\%_]/g, '\\$&')}%`)
  }
  const { data, error } = await query
    .order('created_at', { ascending: false })
    .order('id')
    .range(from, from + size - 1)
  if (error) throw error
  return data
}

export type Movement = Awaited<ReturnType<typeof listMovements>>[number]

export async function updateMovement(v: {
  id: string
  quantity: number
  description: string
  direction: Direction
}) {
  const { error } = await supabase.rpc('update_movement', {
    p_movement_id: v.id,
    p_quantity: v.quantity,
    p_description: v.description.trim() || undefined,
    p_direction: v.direction,
  })
  if (error) throw error
}

export async function cancelMovement(id: string, reason: string) {
  const { error } = await supabase.rpc('cancel_movement', { p_movement_id: id, p_reason: reason })
  if (error) throw error
}

export function movementErrorMessage(error: unknown): string {
  const e = error as { code?: string; message?: string } | null
  // mensagens levantadas pelas próprias funções do banco, já em português
  if (e?.message && ['22023', '23514', 'P0002'].includes(e.code ?? '')) return e.message
  if (e?.code === '42501') return 'Você não tem permissão para esta ação.'
  return 'Não foi possível concluir. Verifique a conexão e o histórico antes de repetir.'
}
