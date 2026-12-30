import { useRouter } from 'expo-router'
import { useHeaderHeight } from 'expo-router/react-navigation'
import { useCallback, useEffect, useState } from 'react'
import { FlatList, KeyboardAvoidingView, Pressable, StyleSheet, TextInput } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { Text, View } from '@/components/Themed'
import { useColorScheme } from '@/components/useColorScheme'
import Colors from '@/constants/Colors'
import { movementErrorMessage } from '@/features/movements/api'
import { listProducts, type ProductRow } from '@/features/products/api'
import { moneyToInput, normalizeText, parseMoney } from '@/features/products/format'
import { listSuppliers, type Supplier } from '@/features/suppliers/api'
import {
  cancelCommercialOperation,
  newTransactionRequestId,
  registerCommercialOperation,
} from '@/features/transactions/api'

type CartEntry = {
  qty: number
  priceText: string
}

export default function PurchaseScreen() {
  const router = useRouter()
  const scheme = useColorScheme()
  const headerHeight = useHeaderHeight()
  const insets = useSafeAreaInsets()
  const [products, setProducts] = useState<ProductRow[] | null>(null)
  const [suppliers, setSuppliers] = useState<Supplier[]>([])
  const [supplierId, setSupplierId] = useState<string | null>(null)
  const [cart, setCart] = useState<Record<string, CartEntry>>({})
  const [query, setQuery] = useState('')
  const [notes, setNotes] = useState('')
  const [requestId, setRequestId] = useState(newTransactionRequestId)
  const [savedTxId, setSavedTxId] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(() => {
    listProducts()
      .then((data) => setProducts(data.filter((p) => p.ativo)))
      .catch(() => setError('Não foi possível carregar os produtos.'))
    listSuppliers()
      .then((data) => setSuppliers(data.filter((s) => s.ativo)))
      .catch(() => {})
  }, [])
  useEffect(load, [load])

  const chosen = (products ?? []).filter((p) => (cart[p.id]?.qty ?? 0) > 0)
  const q = normalizeText(query.trim())
  const visible = q
    ? (products ?? []).filter((p) => normalizeText(p.nome).includes(q))
    : [...chosen, ...(products ?? []).filter((p) => !(cart[p.id]?.qty ?? 0))]

  const units = chosen.reduce((n, p) => n + cart[p.id].qty, 0)
  const hasInvalidPrice = chosen.some((p) => parseMoney(cart[p.id].priceText) === null)
  const total = chosen.reduce((n, p) => {
    const unitCost = parseMoney(cart[p.id].priceText) ?? 0
    return n + cart[p.id].qty * unitCost
  }, 0)

  function add(p: ProductRow, amount: number) {
    if (busy) return
    setError(null)
    setCart((c) => {
      const prev = c[p.id] ?? { qty: 0, priceText: moneyToInput(p.purchase_price) }
      const nextQty = Math.max(0, prev.qty + amount)
      return { ...c, [p.id]: { ...prev, qty: nextQty } }
    })
  }

  function setPrice(id: string, priceText: string) {
    setError(null)
    setCart((c) => ({ ...c, [id]: { ...c[id], priceText } }))
  }

  const money = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })

  async function handleConfirm() {
    if (busy || !units || hasInvalidPrice) return
    setBusy(true)
    setError(null)
    try {
      const txId = await registerCommercialOperation({
        type: 'purchase',
        requestId,
        notes,
        supplierId,
        items: chosen.map((p) => ({
          product_id: p.id,
          input_quantity: cart[p.id].qty,
          input_unit_name: 'un.',
          conversion_factor: 1,
          effective_unit_price: parseMoney(cart[p.id].priceText) ?? p.purchase_price,
        })),
      })
      setSavedTxId(txId)
    } catch (e) {
      setError(movementErrorMessage(e))
      load()
    } finally {
      setBusy(false)
    }
  }

  async function handleUndo() {
    if (!savedTxId || busy) return
    setBusy(true)
    setError(null)
    try {
      await cancelCommercialOperation(savedTxId, 'Compra desfeita logo após o registro')
      setSavedTxId(null)
      setRequestId(newTransactionRequestId())
    } catch (e) {
      setError(movementErrorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  if (savedTxId) {
    return (
      <View style={styles.done}>
        <Text style={styles.title}>Compra registrada</Text>
        <Text style={styles.center}>{units} un. · {money(total)}</Text>
        {error ? <Text style={styles.error}>{error}</Text> : null}
        <Pressable style={styles.button} disabled={busy} onPress={() => router.back()}>
          <Text style={styles.white}>Concluir</Text>
        </Pressable>
        <Pressable style={styles.step} disabled={busy} onPress={() => void handleUndo()}>
          <Text style={styles.error}>{busy ? 'Desfazendo...' : 'Desfazer compra'}</Text>
        </Pressable>
      </View>
    )
  }

  const inputColor = { color: Colors[scheme].text }

  return (
    <KeyboardAvoidingView behavior="padding" keyboardVerticalOffset={headerHeight} style={styles.flex}>
      <TextInput
        style={[styles.search, inputColor]}
        value={query}
        onChangeText={setQuery}
        placeholder="Buscar produto"
        placeholderTextColor="#888"
      />
      <FlatList
        data={visible}
        extraData={cart}
        keyExtractor={(p) => p.id}
        keyboardShouldPersistTaps="handled"
        ListEmptyComponent={
          <Text style={styles.row}>{products ? 'Nenhum produto encontrado.' : 'Carregando...'}</Text>
        }
        renderItem={({ item }) => {
          const entry = cart[item.id]
          const count = entry?.qty ?? 0
          return (
            <View style={styles.row}>
              <Pressable style={styles.line} onPress={() => { add(item, 1); setQuery('') }}>
                <View style={styles.flex}>
                  <Text style={styles.name}>{item.nome}</Text>
                  <Text style={styles.muted}>
                    Custo cadastro: {money(item.purchase_price)} · saldo {item.current_stock}
                  </Text>
                </View>
                {count ? <Text style={styles.title}>{count}</Text> : null}
              </Pressable>
              {count ? (
                <View style={styles.controls}>
                  <View style={styles.line}>
                    <Pressable style={styles.step} onPress={() => add(item, -1)}>
                      <Text style={styles.title}>−</Text>
                    </Pressable>
                    <Pressable style={styles.step} onPress={() => add(item, 1)}>
                      <Text style={styles.title}>+</Text>
                    </Pressable>
                    {item.pack_size ? (
                      <Pressable style={styles.step} onPress={() => add(item, item.pack_size!)}>
                        <Text>+ {item.pack_name} ({item.pack_size})</Text>
                      </Pressable>
                    ) : null}
                  </View>
                  <View style={styles.priceRow}>
                    <Text style={styles.muted}>Custo efetivo/un. (R$):</Text>
                    <TextInput
                      style={[styles.priceInput, inputColor]}
                      value={entry.priceText}
                      onChangeText={(t) => setPrice(item.id, t)}
                      keyboardType="decimal-pad"
                      placeholder="0,00"
                      placeholderTextColor="#888"
                    />
                  </View>
                </View>
              ) : null}
            </View>
          )
        }}
      />
      <View style={[styles.footer, { paddingBottom: 12 + insets.bottom }]}>
        {chosen.length > 0 ? (
          <>
            {suppliers.length > 0 ? (
              <View style={styles.chipRow}>
                <Pressable
                  style={[styles.chip, supplierId === null && styles.chipSelected]}
                  onPress={() => setSupplierId(null)}>
                  <Text style={supplierId === null ? styles.chipWhite : undefined}>Sem fornecedor</Text>
                </Pressable>
                {suppliers.map((s) => (
                  <Pressable
                    key={s.id}
                    style={[styles.chip, supplierId === s.id && styles.chipSelected]}
                    onPress={() => setSupplierId(s.id)}>
                    <Text style={supplierId === s.id ? styles.chipWhite : undefined}>{s.nome}</Text>
                  </Pressable>
                ))}
              </View>
            ) : null}
            <TextInput
              style={[styles.notes, inputColor]}
              value={notes}
              onChangeText={setNotes}
              placeholder="Observações (opcional)"
              placeholderTextColor="#888"
            />
          </>
        ) : null}
        {hasInvalidPrice ? <Text style={styles.error}>Há custo unitário inválido.</Text> : null}
        {error ? <Text style={styles.error}>{error}</Text> : null}
        <Pressable
          style={[styles.button, (busy || !units || hasInvalidPrice) && styles.disabled]}
          disabled={busy || !units || hasInvalidPrice}
          onPress={() => void handleConfirm()}>
          <Text style={styles.white}>
            {busy ? 'Registrando...' : units ? `Registrar ${units} un. · ${money(total)}` : 'Toque nos produtos'}
          </Text>
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  )
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  search: { margin: 16, marginBottom: 4, borderWidth: 1, borderColor: '#8885', borderRadius: 8, padding: 12, fontSize: 16 },
  row: { paddingHorizontal: 16, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#8886' },
  line: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 10, minHeight: 48 },
  controls: { gap: 8, marginTop: 6 },
  priceRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  priceInput: { minWidth: 96, borderWidth: 1, borderColor: '#8885', borderRadius: 8, paddingHorizontal: 10, paddingVertical: 8, fontSize: 16 },
  step: { minWidth: 52, minHeight: 44, paddingHorizontal: 12, borderWidth: 1, borderColor: '#8885', borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  name: { fontSize: 16, fontWeight: '600' },
  title: { fontSize: 22, fontWeight: 'bold', textAlign: 'center' },
  muted: { opacity: 0.6 },
  center: { textAlign: 'center', fontSize: 17 },
  notes: { borderWidth: 1, borderColor: '#8885', borderRadius: 8, paddingHorizontal: 12, paddingVertical: 8, fontSize: 15 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { borderWidth: 1, borderColor: '#8885', borderRadius: 20, paddingHorizontal: 12, minHeight: 36, justifyContent: 'center' },
  chipSelected: { backgroundColor: '#2f95dc', borderColor: '#2f95dc' },
  chipWhite: { color: '#fff', fontWeight: '600' },
  footer: { paddingHorizontal: 16, paddingTop: 12, gap: 8 },
  button: { backgroundColor: '#2f95dc', borderRadius: 8, minHeight: 56, alignItems: 'center', justifyContent: 'center' },
  white: { color: '#fff', fontWeight: '600', fontSize: 16 },
  disabled: { opacity: 0.5 },
  error: { color: '#d33' },
  done: { flex: 1, justifyContent: 'center', padding: 24, gap: 16 },
})
