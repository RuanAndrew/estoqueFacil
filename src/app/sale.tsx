import { useRouter } from 'expo-router'
import { useHeaderHeight } from 'expo-router/react-navigation'
import { useCallback, useEffect, useState } from 'react'
import { FlatList, KeyboardAvoidingView, Pressable, StyleSheet, TextInput } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { Text, View } from '@/components/Themed'
import { useColorScheme } from '@/components/useColorScheme'
import Colors from '@/constants/Colors'
import { listCustomers, type Customer, type PaymentMethod } from '@/features/customers/api'
import { movementErrorMessage } from '@/features/movements/api'
import { listProducts, type ProductRow } from '@/features/products/api'
import { moneyToInput, normalizeText, parseMoney } from '@/features/products/format'
import {
  cancelCommercialOperation,
  newTransactionRequestId,
  registerCommercialOperation,
} from '@/features/transactions/api'

const PAY_METHODS: { value: PaymentMethod; label: string }[] = [
  { value: 'dinheiro', label: 'Dinheiro' },
  { value: 'pix', label: 'Pix' },
  { value: 'debito', label: 'Débito' },
  { value: 'credito', label: 'Crédito' },
  { value: 'fiado', label: 'Fiado' },
]

type CartEntry = {
  qty: number
  priceText: string
}

export default function SaleScreen() {
  const router = useRouter()
  const scheme = useColorScheme()
  const headerHeight = useHeaderHeight()
  const insets = useSafeAreaInsets()
  const [products, setProducts] = useState<ProductRow[] | null>(null)
  const [customers, setCustomers] = useState<Customer[]>([])
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('dinheiro')
  const [customerId, setCustomerId] = useState<string | null>(null)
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
    listCustomers()
      .then((data) => setCustomers(data.filter((c) => c.ativo)))
      .catch(() => {})
  }, [])
  useEffect(load, [load])

  const chosen = (products ?? []).filter((p) => (cart[p.id]?.qty ?? 0) > 0)
  const q = normalizeText(query.trim())
  // sem busca, os escolhidos ficam no topo para conferência
  const visible = q
    ? (products ?? []).filter((p) => normalizeText(p.nome).includes(q))
    : [...chosen, ...(products ?? []).filter((p) => !(cart[p.id]?.qty ?? 0))]
  const units = chosen.reduce((n, p) => n + cart[p.id].qty, 0)
  const hasInvalidPrice = chosen.some((p) => parseMoney(cart[p.id].priceText) === null)
  const total = chosen.reduce((n, p) => {
    const unitPrice = parseMoney(cart[p.id].priceText) ?? 0
    return n + cart[p.id].qty * unitPrice
  }, 0)
  const missingCustomer = paymentMethod === 'fiado' && !customerId
  const short = chosen.some((p) => cart[p.id].qty > p.current_stock)

  function add(p: ProductRow, amount: number) {
    if (busy) return
    setError(null)
    setCart((c) => {
      const prev = c[p.id] ?? { qty: 0, priceText: moneyToInput(p.sale_price) }
      return { ...c, [p.id]: { ...prev, qty: Math.max(0, prev.qty + amount) } }
    })
  }

  function setPrice(id: string, priceText: string) {
    setError(null)
    setCart((c) => ({ ...c, [id]: { ...c[id], priceText } }))
  }

  async function submit(action: () => Promise<void>, after: () => void) {
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      await action()
      after()
    } catch (e) {
      setError(movementErrorMessage(e))
      load()
    } finally {
      setBusy(false)
    }
  }

  const money = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })

  if (savedTxId) {
    return (
      <View style={styles.done}>
        <Text style={styles.title}>Venda registrada</Text>
        <Text style={styles.center}>{units} un. · {money(total)}</Text>
        {error ? <Text style={styles.error}>{error}</Text> : null}
        <Pressable style={styles.button} disabled={busy} onPress={() => router.back()}>
          <Text style={styles.white}>Concluir</Text>
        </Pressable>
        <Pressable style={styles.step} disabled={busy}
          onPress={() => submit(
            () => cancelCommercialOperation(savedTxId, 'Venda desfeita logo após o registro'),
            () => {
              setSavedTxId(null)
              setRequestId(newTransactionRequestId())
            }
          )}>
          <Text style={styles.error}>Desfazer venda</Text>
        </Pressable>
      </View>
    )
  }

  const inputColor = { color: Colors[scheme].text }

  return (
    <KeyboardAvoidingView behavior="padding" keyboardVerticalOffset={headerHeight} style={styles.flex}>
      <TextInput style={[styles.search, { color: Colors[scheme].text }]} value={query}
        onChangeText={setQuery} placeholder="Buscar produto" placeholderTextColor="#888" />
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
                  <Text style={count > item.current_stock ? styles.error : styles.muted}>
                    {money(item.sale_price)} · saldo {item.current_stock}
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
                    <Text style={styles.muted}>Preço efetivo/un. (R$):</Text>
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
            <View style={styles.chipRow}>
              {PAY_METHODS.map((m) => (
                <Pressable
                  key={m.value}
                  style={[styles.chip, paymentMethod === m.value && styles.chipSelected]}
                  onPress={() => setPaymentMethod(m.value)}>
                  <Text style={paymentMethod === m.value ? styles.chipWhite : undefined}>{m.label}</Text>
                </Pressable>
              ))}
            </View>
            {paymentMethod === 'fiado' ? (
              <View style={styles.chipRow}>
                {customers.length === 0 ? (
                  <Text style={styles.error}>Cadastre um cliente em Mais → Clientes e fiado.</Text>
                ) : (
                  customers.map((c) => (
                    <Pressable
                      key={c.id}
                      style={[styles.chip, customerId === c.id && styles.chipSelected]}
                      onPress={() => setCustomerId(c.id)}>
                      <Text style={customerId === c.id ? styles.chipWhite : undefined}>{c.nome}</Text>
                    </Pressable>
                  ))
                )}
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
        {missingCustomer ? <Text style={styles.error}>Selecione o cliente para fiado.</Text> : null}
        {short ? <Text style={styles.error}>Há item acima do saldo.</Text> : null}
        {hasInvalidPrice ? <Text style={styles.error}>Há preço unitário inválido.</Text> : null}
        {error ? <Text style={styles.error}>{error}</Text> : null}
        <Pressable style={[styles.button, (busy || short || !units || hasInvalidPrice || missingCustomer) && styles.disabled]}
          disabled={busy || short || !units || hasInvalidPrice || missingCustomer}
          onPress={() => submit(
            async () => {
              const txId = await registerCommercialOperation({
                type: 'sale',
                requestId,
                notes,
                paymentMethod,
                customerId: paymentMethod === 'fiado' ? customerId : null,
                items: chosen.map((p) => ({
                  product_id: p.id,
                  input_quantity: cart[p.id].qty,
                  input_unit_name: 'un.',
                  conversion_factor: 1,
                  effective_unit_price: parseMoney(cart[p.id].priceText) ?? p.sale_price,
                })),
              })
              setSavedTxId(txId)
            },
            () => {}
          )}>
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
