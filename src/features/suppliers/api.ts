import { supabase } from '@/lib/supabase'

export type Supplier = {
  id: string
  nome: string
  telefone: string | null
  observacoes: string | null
  ativo: boolean
  created_at: string
}

export async function listSuppliers(): Promise<Supplier[]> {
  const { data, error } = await supabase
    .from('suppliers' as never)
    .select('*')
    .order('nome')
  if (error) throw error
  return (data ?? []) as unknown as Supplier[]
}

export async function createSupplier(v: {
  nome: string
  telefone?: string
  observacoes?: string
}): Promise<Supplier> {
  const { data, error } = await supabase
    .from('suppliers' as never)
    .insert({
      nome: v.nome.trim(),
      telefone: v.telefone?.trim() || null,
      observacoes: v.observacoes?.trim() || null,
    } as never)
    .select('*')
    .single()
  if (error) throw error
  return data as unknown as Supplier
}
