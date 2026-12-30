import { supabase } from '@/lib/supabase'
import { newUuid } from '@/lib/uuid'

export type PaymentMethod = 'dinheiro' | 'pix' | 'debito' | 'credito' | 'fiado' | 'outro'
export type ReceivableStatus = 'open' | 'partially_paid' | 'paid' | 'canceled'

export type Customer = {
  id: string
  nome: string
  telefone: string | null
  observacoes: string | null
  credit_limit: number | null
  ativo: boolean
  created_at: string
}

export type Receivable = {
  id: string
  transaction_id: string
  customer_id: string
  original_amount: number
  paid_amount: number
  due_date: string | null
  status: ReceivableStatus
  notes: string | null
  created_at: string
  customers: { nome: string } | null
}

export const newPaymentRequestId = newUuid

// "as never": tabelas e RPCs novas aguardam regeneração de database.types.ts após migration local/teste
export async function listCustomers(): Promise<Customer[]> {
  const { data, error } = await supabase
    .from('customers' as never)
    .select('*')
    .order('nome')
  if (error) throw error
  return (data ?? []) as unknown as Customer[]
}

export async function createCustomer(v: {
  nome: string
  telefone?: string
  observacoes?: string
}): Promise<Customer> {
  const { data, error } = await supabase
    .from('customers' as never)
    .insert({
      nome: v.nome.trim(),
      telefone: v.telefone?.trim() || null,
      observacoes: v.observacoes?.trim() || null,
    } as never)
    .select('*')
    .single()
  if (error) throw error
  return data as unknown as Customer
}

export async function listOpenReceivables(): Promise<Receivable[]> {
  const { data, error } = await supabase
    .from('receivables' as never)
    .select('*, customers(nome)')
    .in('status', ['open', 'partially_paid'])
    .order('created_at', { ascending: false })
  if (error) throw error
  return (data ?? []) as unknown as Receivable[]
}

export async function registerReceivablePayment(v: {
  receivableId: string
  requestId: string
  amount: number
  paymentMethod: Exclude<PaymentMethod, 'fiado'>
  notes?: string
}): Promise<string> {
  const { data, error } = await supabase.rpc(
    'register_receivable_payment' as never,
    {
      p_receivable_id: v.receivableId,
      p_request_id: v.requestId,
      p_amount: v.amount,
      p_payment_method: v.paymentMethod,
      p_notes: v.notes?.trim() || null,
    } as never
  )
  if (error) throw error
  return data as unknown as string
}

export async function reverseReceivablePayment(
  paymentId: string,
  reason: string
): Promise<void> {
  const { error } = await supabase.rpc(
    'reverse_receivable_payment' as never,
    { p_payment_id: paymentId, p_reason: reason } as never
  )
  if (error) throw error
}
