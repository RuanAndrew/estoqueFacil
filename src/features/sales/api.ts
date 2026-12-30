import { supabase } from '@/lib/supabase'
import { newUuid } from '@/lib/uuid'

export type SaleItem = { product_id: string; quantity: number }

export const newBatchId = newUuid

// "as never": as funções novas ainda não estão em database.types.ts
export async function registerSale(items: SaleItem[], batchId: string) {
  const { error } = await supabase.rpc(
    'register_sale' as never,
    { p_items: items, p_batch_id: batchId } as never
  )
  if (error) throw error
}

export async function cancelSale(batchId: string, reason?: string) {
  const { error } = await supabase.rpc(
    'cancel_sale' as never,
    {
      p_batch_id: batchId,
      ...(reason ? { p_reason: reason } : {}),
    } as never
  )
  if (error) throw error
}
