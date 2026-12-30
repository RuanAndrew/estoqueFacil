import { supabase } from '@/lib/supabase'

export type InventoryCountStatus = 'open' | 'completed' | 'canceled'

export type InventoryCount = {
  id: string
  product_id: string
  status: InventoryCountStatus
  expected_stock: number
  counted_stock: number | null
  difference: number | null
  reason: string | null
  started_at: string
  expires_at: string
  finished_at: string | null
  products: { nome: string } | null
}

// "as never": tabela e RPCs novas aguardam regeneração de database.types.ts após migration local/teste
export async function listOpenInventoryCounts(): Promise<InventoryCount[]> {
  const { data, error } = await supabase
    .from('inventory_counts' as never)
    .select('*, products(nome)')
    .eq('status', 'open')
    .order('started_at', { ascending: false })
  if (error) throw error
  return (data ?? []) as unknown as InventoryCount[]
}

export async function startInventoryCount(productId: string, durationHours = 4): Promise<string> {
  const { data, error } = await supabase.rpc(
    'start_inventory_count' as never,
    { p_product_id: productId, p_duration_hours: durationHours } as never
  )
  if (error) throw error
  return data as unknown as string
}

export async function completeInventoryCount(
  countId: string,
  countedStock: number,
  reason?: string
): Promise<string | null> {
  const { data, error } = await supabase.rpc(
    'complete_inventory_count' as never,
    {
      p_count_id: countId,
      p_counted_stock: countedStock,
      p_reason: reason?.trim() || null,
    } as never
  )
  if (error) throw error
  return (data ?? null) as unknown as string | null
}

export async function cancelInventoryCount(countId: string, reason: string): Promise<void> {
  const { error } = await supabase.rpc(
    'cancel_inventory_count' as never,
    { p_count_id: countId, p_reason: reason } as never
  )
  if (error) throw error
}
