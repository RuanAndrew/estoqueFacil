import { useFocusEffect } from 'expo-router'
import { useCallback, useState } from 'react'
import { FlatList, Pressable, StyleSheet, TextInput } from 'react-native'

import { Text, View } from '@/components/Themed'
import { useColorScheme } from '@/components/useColorScheme'
import Colors from '@/constants/Colors'
import {
  cancelMovement,
  listMovements,
  movementErrorMessage,
  TYPE_LABEL,
  updateMovement,
  type Direction,
  type Movement,
} from '@/features/movements/api'
import { parseInteger } from '@/features/products/format'

function formatPrice(value: number | null) {
  if (value === null) return 'não registrado'
  return value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
}

export default function HistoryScreen() {
  const scheme = useColorScheme()
  const [items, setItems] = useState<Movement[]>([])
  const [error, setError] = useState<string | null>(null)
  const [canceling, setCanceling] = useState<string | null>(null)
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [editing, setEditing] = useState<{
    id: string
    quantity: string
    description: string
    direction: Direction
  } | null>(null)

  const load = useCallback(() => {
    listMovements()
      .then((data) => {
        setItems(data)
        setError(null)
      })
      .catch(() => setError('Não foi possível carregar o histórico.'))
  }, [])
  useFocusEffect(load)

  async function confirmCancel(id: string) {
    if (!reason.trim()) return setError('Informe o motivo do cancelamento.')
    setBusy(true)
    try {
      await cancelMovement(id, reason)
      setCanceling(null)
      load()
    } catch (e) {
      setError(movementErrorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  function startEdit(m: Movement) {
    setError(null)
    setCanceling(null)
    setEditing({
      id: m.id,
      quantity: String(m.quantity),
      description: m.description ?? '',
      direction: m.direction,
    })
  }

  async function saveEdit(m: Movement) {
    if (!editing) return
    const quantity = parseInteger(editing.quantity)
    if (!quantity) return setError('Informe uma quantidade maior que zero.')
    if (m.type === 'other' && !editing.description.trim()) {
      return setError('Descreva a movimentação.')
    }
    setBusy(true)
    try {
      await updateMovement({ ...editing, quantity })
      setEditing(null)
      load()
    } catch (e) {
      setError(movementErrorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  const inputStyle = [styles.input, { color: Colors[scheme].text }]

  return (
    <View style={styles.container}>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <FlatList
        data={items}
        keyExtractor={(m) => m.id}
        keyboardShouldPersistTaps="handled"
        ListEmptyComponent={<Text style={styles.row}>Nenhuma movimentação.</Text>}
        renderItem={({ item }) => (
          <View style={styles.row}>
            <Text style={styles.name}>
              {item.products?.nome} {item.direction === 'in' ? '+' : '−'}{item.quantity}
            </Text>
            <Text style={styles.muted}>
              {TYPE_LABEL[item.type]} · {new Date(item.created_at).toLocaleString('pt-BR')}
              {item.updated_at ? ' · editada' : ''}
            </Text>
            <Text style={styles.muted}>
              Compra/un.: {formatPrice(item.unit_purchase_price)} · Venda/un.: {formatPrice(item.unit_sale_price)}
            </Text>
            {item.description ? <Text>{item.description}</Text> : null}
            {item.canceled_at ? (
              <Text style={styles.error}>Cancelada: {item.cancel_reason}</Text>
            ) : editing?.id === item.id ? (
              <View>
                <TextInput style={inputStyle} value={editing.quantity} keyboardType="number-pad"
                  onChangeText={(quantity) => setEditing({ ...editing, quantity })} />
                <TextInput style={inputStyle} value={editing.description}
                  placeholder="Descrição" placeholderTextColor="#888"
                  onChangeText={(description) => setEditing({ ...editing, description })} />
                {item.type === 'adjustment' || item.type === 'other' ? (
                  <Pressable onPress={() => setEditing({
                    ...editing, direction: editing.direction === 'in' ? 'out' : 'in',
                  })}>
                    <Text style={styles.action}>
                      {editing.direction === 'in' ? 'Entrada' : 'Saída'} (tocar para trocar)
                    </Text>
                  </Pressable>
                ) : null}
                <Pressable onPress={() => void saveEdit(item)} disabled={busy}>
                  <Text style={styles.action}>Salvar</Text>
                </Pressable>
                <Pressable onPress={() => setEditing(null)} disabled={busy}>
                  <Text style={styles.action}>Voltar</Text>
                </Pressable>
              </View>
            ) : canceling === item.id ? (
              <View>
                <TextInput style={[styles.input, { color: Colors[scheme].text }]} value={reason}
                  onChangeText={setReason} placeholder="Motivo" placeholderTextColor="#888" />
                <Pressable onPress={() => void confirmCancel(item.id)} disabled={busy}>
                  <Text style={styles.error}>Confirmar cancelamento</Text>
                </Pressable>
                <Pressable onPress={() => setCanceling(null)} disabled={busy}>
                  <Text style={styles.action}>Voltar</Text>
                </Pressable>
              </View>
            ) : (
              <View>
                <Pressable onPress={() => startEdit(item)} disabled={busy}>
                  <Text style={styles.action}>Editar</Text>
                </Pressable>
                <Pressable onPress={() => { setEditing(null); setCanceling(item.id); setReason('') }}>
                  <Text style={styles.action}>Cancelar movimentação</Text>
                </Pressable>
              </View>
            )}
          </View>
        )}
      />
    </View>
  )
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  row: { padding: 16, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#8886' },
  name: { fontSize: 16, fontWeight: '600' },
  muted: { opacity: 0.6 },
  input: { borderWidth: 1, borderColor: '#8885', borderRadius: 8, padding: 10, marginTop: 8 },
  action: { color: '#2f95dc', paddingVertical: 8 },
  error: { color: '#d33', paddingVertical: 8, paddingHorizontal: 2 },
})

