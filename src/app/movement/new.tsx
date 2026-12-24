import { useLocalSearchParams, useRouter } from 'expo-router'
import { useState } from 'react'
import { Pressable, ScrollView, StyleSheet, TextInput } from 'react-native'

import { Text, View } from '@/components/Themed'
import { useColorScheme } from '@/components/useColorScheme'
import Colors from '@/constants/Colors'
import {
  movementErrorMessage,
  registerMovement,
  TYPE_LABEL,
  type Direction,
  type MovementType,
} from '@/features/movements/api'
import { parseInteger } from '@/features/products/format'

const TYPES: MovementType[] = [
  'sale', 'purchase', 'loss', 'customer_return', 'supplier_return', 'adjustment', 'other',
]

export default function NewMovementScreen() {
  const { productId, nome } = useLocalSearchParams<{ productId: string; nome: string }>()
  const router = useRouter()
  const scheme = useColorScheme()
  const [type, setType] = useState<MovementType>('sale')
  const [direction, setDirection] = useState<Direction | undefined>()
  const [quantity, setQuantity] = useState('')
  const [description, setDescription] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const free = type === 'adjustment' || type === 'other'
  const inputStyle = [styles.input, { color: Colors[scheme].text }]

  async function handleSubmit() {
    const qty = parseInteger(quantity)
    if (!qty) return setError('Informe uma quantidade maior que zero.')
    if (free && !direction) return setError('Escolha entrada ou saída.')
    if (type === 'other' && !description.trim()) return setError('Descreva a movimentação.')
    setBusy(true)
    setError(null)
    try {
      await registerMovement({
        productId,
        type,
        quantity: qty,
        direction: free ? direction : undefined,
        description: description.trim() || undefined,
      })
      router.back()
    } catch (e) {
      setError(movementErrorMessage(e))
      setBusy(false)
    }
  }

  function chip(label: string, selected: boolean, onPress: () => void) {
    return (
      <Pressable key={label} onPress={onPress} style={[styles.chip, selected && styles.selected]}>
        <Text style={selected && styles.white}>{label}</Text>
      </Pressable>
    )
  }

  return (
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
      <Text style={styles.title}>{nome}</Text>
      <Text style={styles.hint}>
        Os preços unitários de compra e venda cadastrados para este produto serão copiados
        automaticamente para o histórico desta movimentação.
      </Text>
      <View style={styles.chips}>
        {TYPES.map((t) => chip(TYPE_LABEL[t], t === type, () => setType(t)))}
      </View>
      {free ? (
        <View style={styles.chips}>
          {chip('Entrada', direction === 'in', () => setDirection('in'))}
          {chip('Saída', direction === 'out', () => setDirection('out'))}
        </View>
      ) : null}
      <TextInput style={inputStyle} value={quantity} onChangeText={setQuantity}
        keyboardType="number-pad" placeholder="Quantidade (unidades)" placeholderTextColor="#888" />
      <TextInput style={inputStyle} value={description} onChangeText={setDescription}
        placeholder={type === 'other' ? 'Descrição' : 'Descrição (opcional)'} placeholderTextColor="#888" />
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <Pressable onPress={handleSubmit} disabled={busy} style={[styles.button, busy && { opacity: 0.6 }]}>
        <Text style={styles.white}>{busy ? 'Registrando...' : 'Registrar'}</Text>
      </Pressable>
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 14 },
  title: { fontSize: 20, fontWeight: 'bold' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { borderWidth: 1, borderColor: '#8885', borderRadius: 16, paddingHorizontal: 12, paddingVertical: 8 },
  selected: { backgroundColor: '#2f95dc', borderColor: '#2f95dc' },
  white: { color: '#fff', fontWeight: '600' },
  input: { borderWidth: 1, borderColor: '#8885', borderRadius: 8, padding: 12, fontSize: 16 },
  hint: { fontSize: 13, opacity: 0.65, lineHeight: 18 },
  error: { color: '#d33' },
  button: { backgroundColor: '#2f95dc', borderRadius: 8, padding: 14, alignItems: 'center' },
})

