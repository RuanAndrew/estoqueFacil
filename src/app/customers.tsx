import { useFocusEffect } from 'expo-router'
import { useCallback, useState } from 'react'
import { ActivityIndicator, FlatList, Pressable, StyleSheet, TextInput } from 'react-native'

import { Text, View } from '@/components/Themed'
import { useColorScheme } from '@/components/useColorScheme'
import Colors from '@/constants/Colors'
import {
  createCustomer,
  listCustomers,
  listOpenReceivables,
  newPaymentRequestId,
  registerReceivablePayment,
  type Customer,
  type PaymentMethod,
  type Receivable,
} from '@/features/customers/api'
import { movementErrorMessage } from '@/features/movements/api'
import { parseMoney } from '@/features/products/format'

const PAY_METHODS: { value: Exclude<PaymentMethod, 'fiado'>; label: string }[] = [
  { value: 'dinheiro', label: 'Dinheiro' },
  { value: 'pix', label: 'Pix' },
  { value: 'debito', label: 'Débito' },
  { value: 'credito', label: 'Crédito' },
]

function money(v: number) {
  return v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
}

export default function CustomersScreen() {
  const scheme = useColorScheme()
  const [tab, setTab] = useState<'receivables' | 'customers'>('receivables')
  const [customers, setCustomers] = useState<Customer[] | null>(null)
  const [receivables, setReceivables] = useState<Receivable[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const [newName, setNewName] = useState('')
  const [newPhone, setNewPhone] = useState('')

  const [payingId, setPayingId] = useState<string | null>(null)
  const [payRequestId, setPayRequestId] = useState<string>(newPaymentRequestId)
  const [payAmount, setPayAmount] = useState('')
  const [payMethod, setPayMethod] = useState<Exclude<PaymentMethod, 'fiado'>>('pix')

  const load = useCallback(() => {
    Promise.all([listCustomers(), listOpenReceivables()])
      .then(([c, r]) => {
        setCustomers(c)
        setReceivables(r)
        setError(null)
      })
      .catch(() => {
        setError('Não foi possível carregar clientes e contas a receber.')
      })
  }, [])

  useFocusEffect(
    useCallback(() => {
      load()
    }, [load])
  )

  async function handleAddCustomer() {
    if (!newName.trim() || busy) return
    setBusy(true)
    setError(null)
    try {
      await createCustomer({ nome: newName, telefone: newPhone })
      setNewName('')
      setNewPhone('')
      load()
    } catch (e) {
      setError(movementErrorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  async function handlePay(rec: Receivable) {
    const amount = parseMoney(payAmount)
    if (!amount || amount <= 0) {
      setError('Informe um valor válido maior que zero.')
      return
    }
    setBusy(true)
    setError(null)
    try {
      await registerReceivablePayment({
        receivableId: rec.id,
        requestId: payRequestId,
        amount,
        paymentMethod: payMethod,
      })
      setPayingId(null)
      setPayAmount('')
      setPayRequestId(newPaymentRequestId())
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
      <View style={styles.tabs}>
        <Pressable
          style={[styles.chip, tab === 'receivables' && styles.selected]}
          onPress={() => setTab('receivables')}>
          <Text style={tab === 'receivables' ? styles.white : undefined}>A receber</Text>
        </Pressable>
        <Pressable
          style={[styles.chip, tab === 'customers' && styles.selected]}
          onPress={() => setTab('customers')}>
          <Text style={tab === 'customers' ? styles.white : undefined}>Clientes</Text>
        </Pressable>
      </View>
      {error ? <Text style={styles.error}>{error}</Text> : null}

      {tab === 'customers' ? (
        <>
          <View style={styles.form}>
            <TextInput
              style={inputStyle}
              value={newName}
              onChangeText={setNewName}
              placeholder="Nome do cliente"
              placeholderTextColor="#888"
            />
            <TextInput
              style={inputStyle}
              value={newPhone}
              onChangeText={setNewPhone}
              placeholder="Telefone (opcional)"
              placeholderTextColor="#888"
              keyboardType="phone-pad"
            />
            <Pressable style={styles.button} disabled={busy} onPress={() => void handleAddCustomer()}>
              <Text style={styles.white}>Cadastrar cliente</Text>
            </Pressable>
          </View>
          <FlatList
            data={customers ?? []}
            keyExtractor={(c) => c.id}
            ListEmptyComponent={
              customers ? (
                <Text style={styles.empty}>Nenhum cliente cadastrado.</Text>
              ) : (
                <ActivityIndicator style={styles.empty} />
              )
            }
            renderItem={({ item }) => (
              <View style={styles.row}>
                <Text style={styles.name}>{item.nome}</Text>
                {item.telefone ? <Text style={styles.muted}>{item.telefone}</Text> : null}
              </View>
            )}
          />
        </>
      ) : (
        <FlatList
          data={receivables ?? []}
          keyExtractor={(r) => r.id}
          ListEmptyComponent={
            receivables ? (
              <Text style={styles.empty}>Nenhuma conta em aberto.</Text>
            ) : (
              <ActivityIndicator style={styles.empty} />
            )
          }
          renderItem={({ item }) => {
            const remaining = Math.max(0, item.original_amount - item.paid_amount)
            const isPaying = payingId === item.id
            return (
              <View style={styles.row}>
                <Text style={styles.name}>{item.customers?.nome ?? 'Cliente'}</Text>
                <Text style={styles.muted}>
                  Original: {money(item.original_amount)} · Pago: {money(item.paid_amount)}
                </Text>
                <Text style={styles.due}>Saldo devedor: {money(remaining)}</Text>
                {isPaying ? (
                  <View style={styles.payBox}>
                    <View style={styles.tabs}>
                      {PAY_METHODS.map((m) => (
                        <Pressable
                          key={m.value}
                          style={[styles.chip, payMethod === m.value && styles.selected]}
                          onPress={() => setPayMethod(m.value)}>
                          <Text style={payMethod === m.value ? styles.white : undefined}>{m.label}</Text>
                        </Pressable>
                      ))}
                    </View>
                    <TextInput
                      style={inputStyle}
                      value={payAmount}
                      onChangeText={setPayAmount}
                      keyboardType="decimal-pad"
                      placeholder="Valor recebido (R$)"
                      placeholderTextColor="#888"
                    />
                    <Pressable style={styles.button} disabled={busy} onPress={() => void handlePay(item)}>
                      <Text style={styles.white}>Confirmar pagamento</Text>
                    </Pressable>
                    <Pressable onPress={() => setPayingId(null)}>
                      <Text style={styles.link}>Cancelar</Text>
                    </Pressable>
                  </View>
                ) : (
                  <Pressable onPress={() => {
                    setPayingId(item.id)
                    setPayRequestId(newPaymentRequestId())
                    setPayAmount(remaining.toFixed(2).replace('.', ','))
                  }}>
                    <Text style={styles.link}>Registrar pagamento</Text>
                  </Pressable>
                )}
              </View>
            )
          }}
        />
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  tabs: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, padding: 12 },
  chip: { borderWidth: 1, borderColor: '#8885', borderRadius: 24, paddingHorizontal: 14, minHeight: 40, justifyContent: 'center' },
  selected: { backgroundColor: '#2f95dc', borderColor: '#2f95dc' },
  white: { color: '#fff', fontWeight: '600' },
  form: { paddingHorizontal: 16, paddingBottom: 12, gap: 8 },
  input: { borderWidth: 1, borderColor: '#8885', borderRadius: 8, paddingHorizontal: 12, paddingVertical: 10, fontSize: 16 },
  button: { backgroundColor: '#2f95dc', borderRadius: 8, minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  row: { padding: 16, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#8886', gap: 4 },
  name: { fontSize: 16, fontWeight: '600' },
  muted: { opacity: 0.65 },
  due: { fontWeight: '600' },
  link: { color: '#2f95dc', paddingVertical: 8, fontWeight: '600' },
  payBox: { marginTop: 8, gap: 8 },
  error: { color: '#d33', paddingHorizontal: 16, paddingBottom: 8 },
  empty: { textAlign: 'center', opacity: 0.6, marginTop: 32 },
})
