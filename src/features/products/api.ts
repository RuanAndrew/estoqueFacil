import type { Database } from '@/lib/database.types'
import { supabase } from '@/lib/supabase'

export type ProductRow = Database['public']['Tables']['products']['Row']

export type ProductValues = {
  nome: string
  categoryId: string | null
  purchasePrice: number
  salePrice: number
  minimumStock: number
  initialQuantity: number
  packName: string | null
  packSize: number | null
  ativo: boolean
}

export async function listProducts(): Promise<ProductRow[]> {
  const { data, error } = await supabase.from('products').select('*')
  if (error) throw error
  return [...data].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'))
}

export async function getProduct(id: string): Promise<ProductRow | null> {
  const { data, error } = await supabase
    .from('products')
    .select('*')
    .eq('id', id)
    .maybeSingle()
  if (error) throw error
  return data
}

/** Cria o produto e o saldo inicial numa única transação (RPC). */
export async function createProduct(v: ProductValues): Promise<string> {
  const { data, error } = await supabase.rpc('create_product', {
    p_nome: v.nome,
    p_category_id: v.categoryId ?? undefined,
    p_purchase_price: v.purchasePrice,
    p_sale_price: v.salePrice,
    p_minimum_stock: v.minimumStock,
    p_initial_quantity: v.initialQuantity,
    p_pack_name: v.packName ?? undefined,
    p_pack_size: v.packSize ?? undefined,
  })
  if (error) throw error
  return data
}

/** O saldo (current_stock) não é editável aqui: só muda por movimentação. */
export async function updateProduct(id: string, v: ProductValues): Promise<void> {
  const { error } = await supabase
    .from('products')
    .update({
      nome: v.nome,
      category_id: v.categoryId,
      purchase_price: v.purchasePrice,
      sale_price: v.salePrice,
      minimum_stock: v.minimumStock,
      pack_name: v.packName,
      pack_size: v.packSize,
      ativo: v.ativo,
    })
    .eq('id', id)
  if (error) throw error
}

export function productErrorMessage(error: unknown): string {
  const code = (error as { code?: string } | null)?.code
  if (code === '42501') return 'Você não tem permissão para esta ação.'
  if (code === '23514' || code === '22023') return 'Algum valor informado é inválido.'
  return 'Não foi possível salvar. Verifique a conexão e tente novamente.'
}

export type LowStockProduct = Database['public']['Views']['low_stock_products']['Row']

export async function listLowStock(): Promise<LowStockProduct[]> {
  const { data, error } = await supabase.from('low_stock_products').select('*').order('nome')
  if (error) throw error
  return data
}
