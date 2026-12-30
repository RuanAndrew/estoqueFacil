import { getPeriodRange, type PeriodFilter } from '@/lib/dateRange'
import { supabase } from '@/lib/supabase'
import { newUuid } from '@/lib/uuid'

export type TransactionType = 'sale' | 'purchase'
export type TransactionStatus = 'completed' | 'partially_canceled' | 'canceled'

export type CommercialItemInput = {
  product_id: string
  input_quantity: number
  input_unit_name?: string
  conversion_factor?: number
  effective_unit_price?: number
  discount_amount?: number
}

export type CommercialTransactionItem = {
  id: string
  transaction_id: string
  product_id: string
  product_name_snapshot: string
  input_quantity: number
  input_unit_name: string
  conversion_factor: number
  base_quantity: number
  suggested_unit_price: number
  effective_unit_price: number
  discount_amount: number
  line_total: number
  canceled_at: string | null
}

export type CommercialTransaction = {
  id: string
  request_id: string
  type: TransactionType
  status: TransactionStatus
  subtotal: number
  discount_total: number
  total: number
  notes: string | null
  created_by: string
  created_at: string
  canceled_by: string | null
  canceled_at: string | null
  cancel_reason: string | null
  stock_transaction_items: CommercialTransactionItem[]
}

export const newTransactionRequestId = newUuid

// "as never": tabelas e RPCs novas aguardam regeneração de database.types.ts após migration local/teste
export async function registerCommercialOperation(v: {
  type: TransactionType
  requestId: string
  items: CommercialItemInput[]
  notes?: string
  supplierId?: string | null
  customerId?: string | null
  paymentMethod?: string | null
  dueDate?: string | null
}): Promise<string> {
  const { data, error } = await supabase.rpc(
    'register_commercial_operation' as never,
    {
      p_type: v.type,
      p_request_id: v.requestId,
      p_items: v.items,
      p_notes: v.notes?.trim() || null,
      p_supplier_id: v.supplierId ?? null,
      p_customer_id: v.customerId ?? null,
      p_payment_method: v.paymentMethod ?? null,
      p_due_date: v.dueDate ?? null,
    } as never
  )
  if (error) throw error
  return data as unknown as string
}

export async function cancelCommercialOperation(
  transactionId: string,
  reason: string
): Promise<void> {
  const { error } = await supabase.rpc(
    'cancel_commercial_operation' as never,
    { p_transaction_id: transactionId, p_reason: reason } as never
  )
  if (error) throw error
}

export async function listCommercialTransactions(
  period: PeriodFilter,
  from = 0,
  size = 50
): Promise<CommercialTransaction[]> {
  let query = supabase
    .from('stock_transactions' as never)
    .select('*, stock_transaction_items(*)')
  const range = getPeriodRange(period)
  if (range) {
    query = query.gte('created_at', range.from)
    if (range.to) query = query.lt('created_at', range.to)
  }
  const { data, error } = await query
    .order('created_at', { ascending: false })
    .order('id')
    .range(from, from + size - 1)
  if (error) throw error
  return (data ?? []) as unknown as CommercialTransaction[]
}
