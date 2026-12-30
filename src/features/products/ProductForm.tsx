import { useState } from 'react'
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  TextInput,
} from 'react-native'

import { Text, View } from '@/components/Themed'
import { useColorScheme } from '@/components/useColorScheme'
import Colors from '@/constants/Colors'
import type { Category } from '@/features/categories/api'

import type { ProductRow, ProductValues } from './api'
import { formatStock, moneyToInput, parseInteger, parseMoney } from './format'

type Props = {
  mode: 'create' | 'edit'
  categories: Category[]
  initial?: ProductRow
  /** retorna a mensagem de erro, ou null em caso de sucesso */
  onSubmit: (values: ProductValues) => Promise<string | null>
}

export function ProductForm({ mode, categories, initial, onSubmit }: Props) {
  const scheme = useColorScheme()
  const inputStyle = [styles.input, { color: Colors[scheme].text }]

  const [nome, setNome] = useState(initial?.nome ?? '')
  const [categoryId, setCategoryId] = useState<string | null>(initial?.category_id ?? null)
  const [purchase, setPurchase] = useState(initial ? moneyToInput(initial.purchase_price) : '')
  const [sale, setSale] = useState(initial ? moneyToInput(initial.sale_price) : '')
  const [minimum, setMinimum] = useState(initial ? String(initial.minimum_stock) : '')
  const [initialQty, setInitialQty] = useState('')
  const [hasPack, setHasPack] = useState(!!initial?.pack_name)
  const [packName, setPackName] = useState(initial?.pack_name ?? '')
  const [packSize, setPackSize] = useState(initial?.pack_size ? String(initial.pack_size) : '')
  const [ativo, setAtivo] = useState(initial?.ativo ?? true)

  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // preços para os quais o usuário já recebeu o aviso de valor zerado
  const [zeroWarned, setZeroWarned] = useState<string | null>(null)
  const prices = `${purchase}|${sale}`

  // categorias inativas só aparecem se já estiverem ligadas ao produto
  const options = categories.filter((c) => c.ativo || c.id === categoryId)

  async function handleSubmit() {
    if (submitting) return

    if (!nome.trim()) return setError('Informe o nome do produto.')
    const purchasePrice = parseMoney(purchase)
    if (purchasePrice === null) return setError('Preço de compra inválido (ex.: 12,50).')
    const salePrice = parseMoney(sale)
    if (salePrice === null) return setError('Preço de venda inválido (ex.: 12,50).')
    const minimumStock = parseInteger(minimum)
    if (minimumStock === null) return setError('Estoque mínimo deve ser um número inteiro.')
    const initialQuantity = mode === 'create' ? parseInteger(initialQty) : 0
    if (initialQuantity === null) return setError('Estoque inicial deve ser um número inteiro.')

    let finalPackName: string | null = null
    let finalPackSize: number | null = null
    if (hasPack) {
      const size = parseInteger(packSize)
      if (!packName.trim()) return setError('Informe o nome da embalagem (ex.: Fardo).')
      if (size === null || size < 2) {
        return setError('O tamanho da embalagem deve ser um inteiro maior que 1.')
      }
      finalPackName = packName.trim()
      finalPackSize = size
    }

    if ((purchasePrice === 0 || salePrice === 0) && zeroWarned !== prices) {
      setZeroWarned(prices)
      return setError('Há preço zerado (R$ 0,00). Corrija ou toque no botão de novo para confirmar.')
    }

    setError(null)
    setSubmitting(true)
    const message = await onSubmit({
      nome: nome.trim(),
      categoryId,
      purchasePrice,
      salePrice,
      minimumStock,
      initialQuantity,
      packName: finalPackName,
      packSize: finalPackSize,
      ativo,
    })
    // em caso de sucesso a tela chamadora navega de volta
    if (message) {
      setError(message)
      setSubmitting(false)
    }
  }

  return (
    <ScrollView
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={styles.content}>
      {initial ? (
        <View style={styles.stockBox}>
          <Text style={styles.muted}>Saldo atual</Text>
          <Text style={styles.stockValue}>
            {formatStock(initial.current_stock, initial.pack_name, initial.pack_size)}
          </Text>
          <Text style={styles.hint}>
            Para alterar o saldo, registre uma movimentação.
          </Text>
        </View>
      ) : null}

      <Text style={styles.label}>Nome</Text>
      <TextInput
        style={inputStyle}
        value={nome}
        onChangeText={setNome}
        placeholder="Ex.: Cerveja Pilsen 350 ml"
        placeholderTextColor="#888"
        editable={!submitting}
      />

      <Text style={styles.label}>Categoria</Text>
      <View style={styles.chips}>
        <Chip label="Sem categoria" selected={categoryId === null} onPress={() => setCategoryId(null)} />
        {options.map((c) => (
          <Chip
            key={c.id}
            label={c.nome}
            selected={categoryId === c.id}
            onPress={() => setCategoryId(c.id)}
          />
        ))}
      </View>

      <View style={styles.pair}>
        <View style={styles.half}>
          <Text style={styles.label}>Preço de compra (R$)</Text>
          <TextInput
            style={inputStyle}
            value={purchase}
            onChangeText={setPurchase}
            keyboardType="decimal-pad"
            placeholder="0,00"
            placeholderTextColor="#888"
            editable={!submitting}
          />
        </View>
        <View style={styles.half}>
          <Text style={styles.label}>Preço de venda (R$)</Text>
          <TextInput
            style={inputStyle}
            value={sale}
            onChangeText={setSale}
            keyboardType="decimal-pad"
            placeholder="0,00"
            placeholderTextColor="#888"
            editable={!submitting}
          />
        </View>
      </View>

      <View style={styles.pair}>
        <View style={styles.half}>
          <Text style={styles.label}>Estoque mínimo (un.)</Text>
          <TextInput
            style={inputStyle}
            value={minimum}
            onChangeText={setMinimum}
            keyboardType="number-pad"
            placeholder="0"
            placeholderTextColor="#888"
            editable={!submitting}
          />
        </View>
        {mode === 'create' ? (
          <View style={styles.half}>
            <Text style={styles.label}>Estoque inicial (un.)</Text>
            <TextInput
              style={inputStyle}
              value={initialQty}
              onChangeText={setInitialQty}
              keyboardType="number-pad"
              placeholder="0"
              placeholderTextColor="#888"
              editable={!submitting}
            />
          </View>
        ) : (
          <View style={styles.half} />
        )}
      </View>
      {mode === 'create' ? (
        <Text style={styles.hint}>
          O estoque inicial gera automaticamente um registro de saldo inicial.
        </Text>
      ) : null}

      <View style={styles.switchRow}>
        <Text style={styles.switchLabel}>Possui embalagem (fardo, caixa...)</Text>
        <Switch value={hasPack} onValueChange={setHasPack} disabled={submitting} />
      </View>
      {hasPack ? (
        <View style={styles.pair}>
          <View style={styles.half}>
            <Text style={styles.label}>Nome da embalagem</Text>
            <TextInput
              style={inputStyle}
              value={packName}
              onChangeText={setPackName}
              placeholder="Fardo"
              placeholderTextColor="#888"
              editable={!submitting}
            />
          </View>
          <View style={styles.half}>
            <Text style={styles.label}>Unidades por embalagem</Text>
            <TextInput
              style={inputStyle}
              value={packSize}
              onChangeText={setPackSize}
              keyboardType="number-pad"
              placeholder="12"
              placeholderTextColor="#888"
              editable={!submitting}
            />
          </View>
        </View>
      ) : null}

      {mode === 'edit' ? (
        <View style={styles.statusBox}>
          <View style={styles.switchRowCompact}>
            <View style={styles.statusInfo}>
              <Text style={styles.labelInline}>Produto ativo</Text>
              <Text style={styles.hint}>
                {ativo
                  ? 'Disponível para compras, vendas e movimentações.'
                  : 'Inativo: histórico preservado, bloqueado para novas movimentações.'}
              </Text>
            </View>
            <Switch
              value={ativo}
              onValueChange={(next) => {
                if (next) {
                  setAtivo(true)
                  return
                }
                Alert.alert(
                  'Desativar produto?',
                  'O histórico será preservado, mas o produto não poderá ser usado em novas compras, vendas ou movimentações.',
                  [
                    { text: 'Cancelar', style: 'cancel' },
                    { text: 'Desativar', style: 'destructive', onPress: () => setAtivo(false) },
                  ]
                )
              }}
              disabled={submitting}
            />
          </View>
        </View>
      ) : null}

      {error ? <Text style={styles.error}>{error}</Text> : null}

      <Pressable
        style={[styles.button, submitting && styles.disabled]}
        onPress={handleSubmit}
        disabled={submitting}>
        {submitting ? (
          <ActivityIndicator color="#fff" />
        ) : (
          <Text style={styles.buttonText} lightColor="#fff" darkColor="#fff">
            {zeroWarned === prices
              ? 'Salvar com preço zerado'
              : mode === 'create' ? 'Cadastrar produto' : 'Salvar alterações'}
          </Text>
        )}
      </Pressable>
    </ScrollView>
  )
}

function Chip({
  label,
  selected,
  onPress,
}: {
  label: string
  selected: boolean
  onPress: () => void
}) {
  return (
    <Pressable onPress={onPress} style={[styles.chip, selected && styles.chipSelected]}>
      <Text
        style={selected ? styles.chipTextSelected : undefined}
        lightColor={selected ? '#fff' : undefined}
        darkColor={selected ? '#fff' : undefined}>
        {label}
      </Text>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  content: { padding: 16, paddingBottom: 48 },
  label: { marginTop: 14, marginBottom: 6, fontWeight: '600' },
  input: {
    borderWidth: 1,
    borderColor: '#8885',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 16,
  },
  pair: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  half: { flexGrow: 1, flexBasis: 140 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    borderWidth: 1,
    borderColor: '#8885',
    borderRadius: 16,
    paddingHorizontal: 12,
    paddingVertical: 6,
    flexShrink: 0,
  },
  chipSelected: { backgroundColor: '#2f95dc', borderColor: '#2f95dc' },
  chipTextSelected: { fontWeight: '600' },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 20,
  },
  switchRowCompact: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  statusBox: {
    marginTop: 20,
    borderWidth: 1,
    borderColor: '#8885',
    borderRadius: 8,
    padding: 12,
  },
  statusInfo: { flexShrink: 1, marginRight: 12 },
  labelInline: { fontWeight: '600' },
  switchLabel: { flexShrink: 1, marginRight: 12 },
  stockBox: {
    borderWidth: 1,
    borderColor: '#8885',
    borderRadius: 8,
    padding: 12,
  },
  stockValue: { fontSize: 20, fontWeight: 'bold', marginTop: 2 },
  muted: { opacity: 0.6 },
  hint: { opacity: 0.6, fontSize: 13, marginTop: 6 },
  error: { color: '#d33', marginTop: 16 },
  button: {
    backgroundColor: '#2f95dc',
    borderRadius: 8,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: 24,
  },
  disabled: { opacity: 0.6 },
  buttonText: { fontSize: 16, fontWeight: '600' },
})
