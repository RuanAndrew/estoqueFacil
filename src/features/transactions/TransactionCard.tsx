import { useState } from 'react'
import { Pressable, StyleSheet, TextInput } from 'react-native'

import { Text, View } from '@/components/Themed'
import { useColorScheme } from '@/components/useColorScheme'
import Colors from '@/constants/Colors'
import { movementErrorMessage } from '@/features/movements/api'

import {
  cancelCommercialOperation,
  type CommercialTransaction,
} from './api'

const STATUS_LABEL = {
  completed: 'Concluída',
  partially_canceled: 'Parcialmente cancelada',
  canceled: 'Cancelada',
} as const

const REASONS = ['Quantidade errada', 'Produto errado', 'Lançamento duplicado']

function money(value: number) {
  return value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
}

type Props = {
  transaction: CommercialTransaction
  onChanged: () => void
}

/**
 * Cartão de operação comercial — Opção A:
 * exibe TODOS os produtos, quantidades, valores individuais e total sem exigir expansão.
 * Detalhes financeiros, observações e ação de cancelamento ficam na área expandida.
 */
export function TransactionCard({ transaction, onChanged }: Props) {
  const scheme = useColorScheme()
  const [expanded, setExpanded] = useState(false)
  const [canceling, setCanceling] = useState(false)
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const isCanceled = transaction.status === 'canceled'
  const typeLabel = transaction.type === 'sale' ? 'Venda' : 'Compra'
  const items = transaction.stock_transaction_items ?? []

  async function handleConfirmCancel() {
    if (!reason.trim()) {
      setError('Informe o motivo do cancelamento.')
      return
    }
    setBusy(true)
    setError(null)
    try {
      await cancelCommercialOperation(transaction.id, reason)
      setCanceling(false)
      setReason('')
      onChanged()
    } catch (e) {
      setError(movementErrorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Pressable
      style={styles.card}
      onPress={() => {
        if (busy || canceling) return
        setExpanded((v) => !v)
        setError(null)
      }}
      accessibilityRole="button"
      accessibilityState={{ expanded }}>
      <View style={styles.header}>
        <View style={styles.headerMain}>
          <Text style={[styles.title, isCanceled && styles.canceled]}>
            {typeLabel} · {money(transaction.total)}
          </Text>
          <Text style={styles.muted}>
            {new Date(transaction.created_at).toLocaleString('pt-BR')} · {STATUS_LABEL[transaction.status]}
          </Text>
        </View>
        <Text style={styles.chevron}>{expanded ? '▴' : '▾'}</Text>
      </View>

      <View style={styles.itemsList}>
        {items.map((item) => (
          <View key={item.id} style={styles.itemLine}>
            <Text style={[styles.itemName, item.canceled_at && styles.canceled]}>
              {item.base_quantity} un. × {item.product_name_snapshot}
            </Text>
            <Text style={[styles.itemTotal, item.canceled_at && styles.canceled]}>
              {money(item.line_total)}
            </Text>
          </View>
        ))}
      </View>

      {isCanceled && transaction.cancel_reason ? (
        <Text style={styles.error}>Cancelada: {transaction.cancel_reason}</Text>
      ) : null}

      {expanded ? (
        <View style={styles.details}>
          <Text style={styles.muted}>Subtotal: {money(transaction.subtotal)}</Text>
          {transaction.discount_total > 0 ? (
            <Text style={styles.muted}>Descontos: {money(transaction.discount_total)}</Text>
          ) : null}
          <Text style={styles.detailTotal}>Total: {money(transaction.total)}</Text>

          {items.map((item) => (
            <Text key={`d-${item.id}`} style={styles.muted}>
              {item.product_name_snapshot}: efetivo {money(item.effective_unit_price)}/un.
              {item.suggested_unit_price !== item.effective_unit_price
                ? ` (cadastro ${money(item.suggested_unit_price)}/un.)`
                : ''}
            </Text>
          ))}

          {transaction.notes ? <Text style={styles.notes}>Obs.: {transaction.notes}</Text> : null}

          {!isCanceled ? (
            canceling ? (
              <View style={styles.cancelBox}>
                <View style={styles.chips}>
                  {REASONS.map((r) => (
                    <Pressable
                      key={r}
                      onPress={() => setReason(r)}
                      style={[styles.chip, reason === r && styles.selected]}>
                      <Text style={reason === r ? styles.white : undefined}>{r}</Text>
                    </Pressable>
                  ))}
                </View>
                <TextInput
                  style={[styles.input, { color: Colors[scheme].text }]}
                  value={reason}
                  onChangeText={setReason}
                  placeholder="Motivo do cancelamento"
                  placeholderTextColor="#888"
                />
                <View style={styles.cancelActions}>
                  <Pressable onPress={() => void handleConfirmCancel()} disabled={busy}>
                    <Text style={styles.error}>{busy ? 'Cancelando...' : 'Confirmar cancelamento'}</Text>
                  </Pressable>
                  <Pressable onPress={() => setCanceling(false)} disabled={busy}>
                    <Text style={styles.action}>Voltar</Text>
                  </Pressable>
                </View>
              </View>
            ) : (
              <Pressable onPress={() => { setCanceling(true); setReason('') }}>
                <Text style={styles.error}>Cancelar operação</Text>
              </Pressable>
            )
          ) : null}
          {error ? <Text style={styles.error}>{error}</Text> : null}
        </View>
      ) : null}
    </Pressable>
  )
}

const styles = StyleSheet.create({
  card: {
    padding: 16,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#8886',
  },
  header: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  headerMain: { flex: 1, flexShrink: 1 },
  title: { fontSize: 16, fontWeight: '700' },
  muted: { opacity: 0.65, fontSize: 13 },
  chevron: { opacity: 0.5, fontSize: 16, paddingTop: 2 },
  itemsList: { marginTop: 8, gap: 4 },
  itemLine: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
  itemName: { flex: 1, flexShrink: 1, fontSize: 14 },
  itemTotal: { fontSize: 14, fontWeight: '600', flexShrink: 0 },
  details: {
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#8884',
    gap: 4,
  },
  detailTotal: { fontWeight: '600', marginBottom: 4 },
  notes: { marginTop: 4 },
  canceled: { textDecorationLine: 'line-through', opacity: 0.5 },
  cancelBox: { marginTop: 8, gap: 8 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    borderWidth: 1,
    borderColor: '#8885',
    borderRadius: 24,
    paddingHorizontal: 12,
    minHeight: 38,
    justifyContent: 'center',
  },
  selected: { backgroundColor: '#2f95dc', borderColor: '#2f95dc' },
  white: { color: '#fff' },
  input: { borderWidth: 1, borderColor: '#8885', borderRadius: 8, padding: 10 },
  cancelActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 16, marginTop: 4 },
  action: { color: '#2f95dc', paddingVertical: 8 },
  error: { color: '#d33', paddingVertical: 6 },
})
