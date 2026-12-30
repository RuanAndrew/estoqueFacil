import { useFocusEffect } from 'expo-router'
import { useCallback, useState } from 'react'
import { ActivityIndicator, FlatList, Pressable, StyleSheet, TextInput } from 'react-native'

import { Text, View } from '@/components/Themed'
import { useColorScheme } from '@/components/useColorScheme'
import Colors from '@/constants/Colors'
import {
  cancelInventoryCount,
  completeInventoryCount,
  listOpenInventoryCounts,
  startInventoryCount,
  type InventoryCount,
} from '@/features/inventory/api'
import { movementErrorMessage } from '@/features/movements/api'
import { listProducts, type ProductRow } from '@/features/products/api'
import { parseInteger } from '@/features/products/format'

export default function InventoryScreen() {
  const scheme = useColorScheme()
  const [counts, setCounts] = useState<InventoryCount[] | null>(null)
  const [products, setProducts] = useState<ProductRow[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const [activeId, setActiveId] = useState<string | null>(null)
  const [countedText, setCountedText] = useState('')
  const [reason, setReason] = useState('')
  const [canceling, setCanceling] = useState(false)

  const load = useCallback(() => {
    Promise.all([listOpenInventoryCounts(), listProducts()])
      .then(([c, p]) => {
        setCounts(c)
        setProducts(p.filter((item) => item.ativo))
        setError(null)
      })
      .catch(() => {
        setError('Não foi possível carregar os dados de inventário.')
      })
  }, [])

  useFocusEffect(
    useCallback(() => {
      load()
    }, [load])
  )

  async function handleStart(productId: string) {
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      await startInventoryCount(productId, 4)
      load()
    } catch (e) {
      setError(movementErrorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  async function handleComplete(count: InventoryCount) {
    const qty = parseInteger(countedText)
    if (qty === null || qty < 0) {
      setError('Informe uma quantidade inteira maior ou igual a zero.')
      return
    }
    setBusy(true)
    setError(null)
    try {
      await completeInventoryCount(count.id, qty, reason)
      setActiveId(null)
      setCountedText('')
      setReason('')
      load()
    } catch (e) {
      setError(movementErrorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  async function handleCancel(count: InventoryCount) {
    if (!reason.trim()) {
      setError('Informe o motivo do cancelamento.')
      return
    }
    setBusy(true)
    setError(null)
    try {
      await cancelInventoryCount(count.id, reason)
      setActiveId(null)
      setCanceling(false)
      setReason('')
      load()
    } catch (e) {
      setError(movementErrorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  const openProductIds = new Set((counts ?? []).map((c) => c.product_id))
  const availableProducts = (products ?? []).filter((p) => !openProductIds.has(p.id))
  const inputStyle = [styles.input, { color: Colors[scheme].text }]

  return (
    <View style={styles.container}>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <FlatList
        data={availableProducts}
        keyExtractor={(p) => p.id}
        ListHeaderComponent={
          <View style={styles.section}>
            <Text style={styles.heading}>Contagens em aberto ({counts?.length ?? 0})</Text>
            {!counts ? (
              <ActivityIndicator />
            ) : counts.length === 0 ? (
              <Text style={styles.muted}>Nenhum produto em contagem no momento.</Text>
            ) : (
              counts.map((c) => {
                const isActive = activeId === c.id
                const parsed = parseInteger(countedText)
                const diff = parsed !== null ? parsed - c.expected_stock : null
                return (
                  <View key={c.id} style={styles.countCard}>
                    <Text style={styles.name}>{c.products?.nome ?? 'Produto'}</Text>
                    <Text style={styles.muted}>
                      Saldo esperado: {c.expected_stock} un. · bloqueado até{' '}
                      {new Date(c.expires_at).toLocaleTimeString('pt-BR', {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </Text>
                    {isActive ? (
                      <View style={styles.box}>
                        {!canceling ? (
                          <>
                            <TextInput
                              style={inputStyle}
                              value={countedText}
                              onChangeText={setCountedText}
                              keyboardType="number-pad"
                              placeholder="Quantidade física encontrada"
                              placeholderTextColor="#888"
                            />
                            {diff !== null ? (
                              <Text style={diff === 0 ? styles.muted : styles.diff}>
                                Diferença: {diff > 0 ? `+${diff}` : diff} un.
                              </Text>
                            ) : null}
                            <TextInput
                              style={inputStyle}
                              value={reason}
                              onChangeText={setReason}
                              placeholder="Observação / justificativa (opcional)"
                              placeholderTextColor="#888"
                            />
                            <Pressable style={styles.button} disabled={busy} onPress={() => void handleComplete(c)}>
                              <Text style={styles.white}>Confirmar ajuste</Text>
                            </Pressable>
                            <Pressable onPress={() => setCanceling(true)}>
                              <Text style={styles.danger}>Cancelar contagem</Text>
                            </Pressable>
                          </>
                        ) : (
                          <>
                            <TextInput
                              style={inputStyle}
                              value={reason}
                              onChangeText={setReason}
                              placeholder="Motivo do cancelamento"
                              placeholderTextColor="#888"
                            />
                            <Pressable style={styles.dangerBtn} disabled={busy} onPress={() => void handleCancel(c)}>
                              <Text style={styles.white}>Confirmar cancelamento</Text>
                            </Pressable>
                            <Pressable onPress={() => setCanceling(false)}>
                              <Text style={styles.link}>Voltar</Text>
                            </Pressable>
                          </>
                        )}
                      </View>
                    ) : (
                      <Pressable
                        onPress={() => {
                          setActiveId(c.id)
                          setCountedText(String(c.expected_stock))
                          setReason('')
                          setCanceling(false)
                        }}>
                        <Text style={styles.link}>Informar contagem</Text>
                      </Pressable>
                    )}
                  </View>
                )
              })
            )}
            <Text style={[styles.heading, styles.topSpace]}>Iniciar contagem</Text>
          </View>
        }
        renderItem={({ item }) => (
          <View style={styles.row}>
            <View style={styles.flex}>
              <Text style={styles.name}>{item.nome}</Text>
              <Text style={styles.muted}>Saldo atual: {item.current_stock} un.</Text>
            </View>
            <Pressable style={styles.startBtn} disabled={busy} onPress={() => void handleStart(item.id)}>
              <Text style={styles.link}>Contar</Text>
            </Pressable>
          </View>
        )}
      />
    </View>
  )
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  flex: { flex: 1, flexShrink: 1 },
  section: { padding: 16, gap: 10 },
  heading: { fontSize: 17, fontWeight: '700' },
  topSpace: { marginTop: 16 },
  countCard: { borderWidth: 1, borderColor: '#2f95dc88', borderRadius: 8, padding: 12, gap: 4 },
  box: { marginTop: 8, gap: 8 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#8886',
  },
  name: { fontSize: 16, fontWeight: '600' },
  muted: { opacity: 0.65 },
  diff: { fontWeight: '700', color: '#d33' },
  input: { borderWidth: 1, borderColor: '#8885', borderRadius: 8, paddingHorizontal: 12, paddingVertical: 10, fontSize: 16 },
  button: { backgroundColor: '#2f95dc', borderRadius: 8, minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  dangerBtn: { backgroundColor: '#d33', borderRadius: 8, minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  white: { color: '#fff', fontWeight: '600' },
  link: { color: '#2f95dc', fontWeight: '600', paddingVertical: 6 },
  danger: { color: '#d33', fontWeight: '600', paddingVertical: 6 },
  startBtn: { paddingHorizontal: 12, paddingVertical: 6 },
  error: { color: '#d33', padding: 16 },
})
