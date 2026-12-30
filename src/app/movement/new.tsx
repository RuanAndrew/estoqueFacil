import { useLocalSearchParams, useRouter } from 'expo-router'
import { useHeaderHeight } from 'expo-router/react-navigation'
import { useCallback, useEffect, useState } from 'react'
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { Text, View } from '@/components/Themed'
import { useColorScheme } from '@/components/useColorScheme'
import Colors from '@/constants/Colors'
import {
  cancelMovement,
  movementErrorMessage,
  registerMovement,
  TYPE_LABEL,
  type Direction,
  type MovementType,
} from '@/features/movements/api'
import { getProduct, type ProductRow } from '@/features/products/api'
import { formatStock, parseInteger } from '@/features/products/format'
import { newUuid } from '@/lib/uuid'

type Mode = Direction

const TYPES: Record<Mode, MovementType[]> = {
  out: ['sale', 'loss', 'supplier_return', 'adjustment', 'other'],
  in: ['purchase', 'customer_return', 'adjustment', 'other'],
}

// limite da coluna integer do PostgreSQL
const MAX_QUANTITY = 2147483647

export default function NewMovementScreen() {
  const params = useLocalSearchParams<{ productId: string; nome: string; mode?: Mode }>()
  const { productId, nome } = params
  const headerHeight = useHeaderHeight()
  const insets = useSafeAreaInsets()
  const router = useRouter()
  const scheme = useColorScheme()
  const [product, setProduct] = useState<ProductRow | null>(null)
  const [productLoading, setProductLoading] = useState(true)
  const [productError, setProductError] = useState<string | null>(null)
  const [byPack, setByPack] = useState(false)
  const [mode, setMode] = useState<Mode>(params.mode === 'in' ? 'in' : 'out')
  const [type, setType] = useState<MovementType>(mode === 'in' ? 'purchase' : 'sale')
  const [quantity, setQuantity] = useState('1')
  const [saved, setSaved] = useState<{ id: string; summary: string } | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [requestId, setRequestId] = useState(newUuid)
  const [description, setDescription] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const free = type === 'adjustment' || type === 'other'
  const inputStyle = [styles.input, { color: Colors[scheme].text }]

  const [reloadKey, setReloadKey] = useState(0)

  const loadProduct = useCallback(() => {
    setProductLoading(true)
    setProductError(null)
    setReloadKey((k) => k + 1)
  }, [])

  useEffect(() => {
    let cancelled = false
    getProduct(productId)
      .then((data) => {
        if (cancelled) return
        if (!data) {
          setProduct(null)
          setProductError('Produto não encontrado.')
        } else {
          setProduct(data)
        }
      })
      .catch(() => {
        if (cancelled) return
        setProduct(null)
        setProductError('Não foi possível carregar os dados do produto. Verifique a conexão e tente novamente.')
      })
      .finally(() => {
        if (!cancelled) setProductLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [productId, reloadKey])

  const packName = product?.pack_name ?? null
  const packSize = product?.pack_size ?? null
  const factor = byPack && packSize ? packSize : 1
  const typed = parseInteger(quantity)
  const units = typed ? typed * factor : 0
  const short = mode === 'out' && !!product && units > product.current_stock
  const blockedByProduct = productLoading || !!productError || !product || !product.ativo

  function changeMode(next: Mode) {
    setMode(next)
    if (!TYPES[next].includes(type)) setType(TYPES[next][0])
  }

  async function handleUndo() {
    if (!saved || busy) return
    setBusy(true)
    setError(null)
    try {
      await cancelMovement(saved.id, 'Desfeito logo após o registro')
      setSaved(null)
      setRequestId(newUuid())
      setNotice('Lançamento desfeito. Corrija e registre de novo.')
    } catch (e) {
      setError(movementErrorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  async function handleSubmit() {
    if (busy || short || blockedByProduct) return
    if (!units) return setError('Informe uma quantidade inteira maior que zero.')
    if (units > MAX_QUANTITY) return setError('Quantidade grande demais.')
    if (type === 'other' && !description.trim()) return setError('Descreva a movimentação.')
    setBusy(true)
    setError(null)
    setNotice(null)
    try {
      const id = await registerMovement({
        productId,
        type,
        quantity: units,
        direction: free ? mode : undefined,
        description: description.trim() || undefined,
        requestId,
      })
      setSaved({ id, summary: `${TYPE_LABEL[type]}: ${units} un. de ${nome}` })
    } catch (e) {
      setError(movementErrorMessage(e))
    } finally {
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

  if (saved) {
    return (
      <View style={styles.done}>
        <Text style={styles.title}>Registrado</Text>
        <Text style={styles.center}>{saved.summary}</Text>
        {error ? <Text style={styles.error}>{error}</Text> : null}
        <Pressable onPress={() => router.back()} disabled={busy} style={[styles.button, styles.wide]}>
          <Text style={styles.white}>Concluir</Text>
        </Pressable>
        <Pressable onPress={handleUndo} disabled={busy} style={[styles.undo, styles.wide]}>
          <Text style={styles.error}>{busy ? 'Desfazendo...' : 'Desfazer'}</Text>
        </Pressable>
      </View>
    )
  }

  return (
    <KeyboardAvoidingView behavior="padding" keyboardVerticalOffset={headerHeight} style={styles.flex}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
        <Text style={styles.title}>{product?.nome ?? nome}</Text>
        {productLoading ? (
          <ActivityIndicator />
        ) : productError ? (
          <View style={styles.errorBox}>
            <Text style={styles.error}>{productError}</Text>
            <Pressable style={styles.retryButton} onPress={loadProduct}>
              <Text style={styles.retryText}>Tentar novamente</Text>
            </Pressable>
          </View>
        ) : product && !product.ativo ? (
          <Text style={styles.error}>
            Este produto está inativo e não pode receber novas movimentações.
          </Text>
        ) : product ? (
          <Text>Saldo atual: {formatStock(product.current_stock, packName, packSize)}</Text>
        ) : null}
        {notice ? <Text style={styles.value}>{notice}</Text> : null}
        <View style={styles.chips}>
          {chip('Saída', mode === 'out', () => changeMode('out'))}
          {chip('Entrada', mode === 'in', () => changeMode('in'))}
        </View>
        <View style={styles.chips}>
          {TYPES[mode].map((t) => chip(TYPE_LABEL[t], t === type, () => setType(t)))}
        </View>
        {packName && packSize ? (
          <View style={styles.chips}>
            {chip('Unidades', !byPack, () => setByPack(false))}
            {chip(`${packName} (${packSize} un.)`, byPack, () => setByPack(true))}
          </View>
        ) : null}
        <View style={styles.stepper}>
          <Pressable accessibilityLabel="Diminuir quantidade" style={styles.step}
            onPress={() => setQuantity(String(Math.max(1, (typed ?? 0) - 1)))}>
            <Text style={styles.stepText}>−</Text>
          </Pressable>
          <TextInput style={[inputStyle, styles.quantity]} value={quantity} onChangeText={setQuantity}
            keyboardType="number-pad" selectTextOnFocus accessibilityLabel="Quantidade" />
          <Pressable accessibilityLabel="Aumentar quantidade" style={styles.step}
            onPress={() => setQuantity(String((typed ?? 0) + 1))}>
            <Text style={styles.stepText}>+</Text>
          </Pressable>
        </View>
        {!byPack ? (
          <View style={styles.chips}>
            {['6', '12'].map((n) => chip(`${n} un.`, quantity === n, () => setQuantity(n)))}
          </View>
        ) : units ? (
          <Text style={styles.value}>{typed} × {packName} = {units} un.</Text>
        ) : null}
        <TextInput style={inputStyle} value={description} onChangeText={setDescription}
          placeholder={type === 'other' ? 'Descrição' : 'Descrição (opcional)'} placeholderTextColor="#888" />
      </ScrollView>
      <View style={[styles.footer, { paddingBottom: 12 + insets.bottom }]}>
        {short ? (
          <Text style={styles.error}>Só há {product.current_stock} un. em estoque.</Text>
        ) : null}
        {error ? <Text style={styles.error}>{error}</Text> : null}
        <Pressable onPress={handleSubmit} disabled={busy || short || blockedByProduct}
          style={[styles.button, (busy || short || blockedByProduct) && styles.disabled]}>
          <Text style={styles.white}>
            {busy ? 'Registrando...' : units ? `Registrar ${units} un.` : 'Registrar'}
          </Text>
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  )
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 14 },
  title: { fontSize: 20, fontWeight: 'bold', textAlign: 'center' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  flex: { flex: 1 },
  chip: { borderWidth: 1, borderColor: '#8885', borderRadius: 24, paddingHorizontal: 16, minHeight: 48, justifyContent: 'center' },
  selected: { backgroundColor: '#2f95dc', borderColor: '#2f95dc' },
  white: { color: '#fff', fontWeight: '600', fontSize: 16 },
  value: { fontWeight: '600' },
  input: { borderWidth: 1, borderColor: '#8885', borderRadius: 8, padding: 12, fontSize: 16 },
  stepper: { flexDirection: 'row', gap: 12 },
  step: { width: 64, minHeight: 56, borderWidth: 1, borderColor: '#8885', borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  stepText: { fontSize: 28 },
  quantity: { flex: 1, textAlign: 'center', fontSize: 24 },
  footer: { paddingHorizontal: 16, paddingTop: 12, gap: 8 },
  error: { color: '#d33' },
  button: { backgroundColor: '#2f95dc', borderRadius: 8, minHeight: 56, alignItems: 'center', justifyContent: 'center' },
  disabled: { opacity: 0.5 },
  done: { flex: 1, justifyContent: 'center', padding: 24, gap: 16 },
  center: { textAlign: 'center', fontSize: 17 },
  wide: { alignSelf: 'stretch' },
  undo: { minHeight: 56, alignItems: 'center', justifyContent: 'center' },
  errorBox: { gap: 8, paddingVertical: 8 },
  retryButton: {
    alignSelf: 'flex-start',
    borderWidth: 1,
    borderColor: '#2f95dc',
    borderRadius: 8,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  retryText: { color: '#2f95dc', fontWeight: '600' },
})
