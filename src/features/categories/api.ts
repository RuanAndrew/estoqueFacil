import type { Database } from '@/lib/database.types'
import { supabase } from '@/lib/supabase'

export type Category = Database['public']['Tables']['categories']['Row']

export function sortCategories(items: Category[]): Category[] {
  return [...items].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'))
}

export async function listCategories(): Promise<Category[]> {
  const { data, error } = await supabase.from('categories').select('*')
  if (error) throw error
  return sortCategories(data)
}

export async function createCategory(nome: string): Promise<Category> {
  const { data, error } = await supabase
    .from('categories')
    .insert({ nome: nome.trim() })
    .select()
    .single()
  if (error) throw error
  return data
}

export async function updateCategory(
  id: string,
  changes: { nome?: string; ativo?: boolean }
): Promise<Category> {
  const { data, error } = await supabase
    .from('categories')
    .update(changes)
    .eq('id', id)
    .select()
    .single()
  if (error) throw error
  return data
}

export function categoryErrorMessage(error: unknown): string {
  const code = (error as { code?: string } | null)?.code
  if (code === '23505') return 'Já existe uma categoria com esse nome.'
  return 'Não foi possível salvar. Verifique a conexão e tente novamente.'
}
