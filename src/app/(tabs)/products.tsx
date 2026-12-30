import { useFocusEffect, useRouter } from 'expo-router'
import { useCallback, useMemo, useState } from 'react'
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  StyleSheet,
  TextInput,
} from 'react-native'

import { Text, View } from '@/components/Themed'
import { useColorScheme } from '@/components/useColorScheme'
import Colors from '@/constants/Colors'
import { listCategories, type Category } from '@/features/categories/api'
import { listProducts, type ProductRow } from '@/features/products/api'
import { formatStock, normalizeText } from '@/features/products/format'

export default function ProductsScreen() {
  const router = useRouter()
  const scheme = useColorScheme()
  const [products, setProducts] = useState<ProductRow[]>([])
  const [categories, setCategories] = useState<Category[]>([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<'active' | 'all' | 'inactive' | 'out' | 'low'>('active')

  // Recarrega sempre que a aba ganha foco (ex.: ao voltar do cadastro/edição).
  useFocusEffect(
    useCallback(() => {
      let active = true
      Promise.all([listProducts(), listCategories()])
        .then(([p, c]) => {
          if (!active) return
          setProducts(p)
          setCategories(c)
          setLoadError(null)
        })
        .catch(() => {
          if (active) setLoadError('Não foi possível carregar os produtos.')
        })
        .finally(() => {
          if (active) setLoading(false)
        })
      return () => {
        active = false
      }
    }, [])
  )

  async function handleRefresh() {
    setRefreshing(true)
    try {
      const [p, c] = await Promise.all([listProducts(), listCategories()])
      setProducts(p)
      setCategories(c)
      setLoadError(null)
    } catch {
      setLoadError('Não foi possível carregar os produtos.')
    } finally {
      setRefreshing(false)
    }
  }

  const categoryNames = useMemo(
    () => new Map(categories.map((c) => [c.id, c.nome])),
    [categories]
  )

  const visible = useMemo(() => {
    const q = normalizeText(query.trim())
    return products.filter((p) => {
      if (!normalizeText(p.nome).includes(q)) return false
      if (filter === 'active') return p.ativo
      if (filter === 'inactive') return !p.ativo
      if (filter === 'out') return p.ativo && p.current_stock === 0
      if (filter === 'low') return p.ativo && p.current_stock <= p.minimum_stock
      return true
    })
  }, [products, query, filter])

  return (
    <View style={styles.container}>
      <View style={styles.top}>
        <View style={styles.topLine}>
          <TextInput
            style={[styles.input, { color: Colors[scheme].text }]}
            placeholder="Buscar produto"
            placeholderTextColor="#888"
            value={query}
            onChangeText={setQuery}
            autoCorrect={false}
          />
          <Pressable style={styles.newButton} onPress={() => router.push('/product/new')}>
            <Text style={styles.newText} lightColor="#fff" darkColor="#fff">
              Novo
            </Text>
          </Pressable>
        </View>
        <View style={styles.filters}>
          {([
            ['active', 'Ativos'],
            ['low', 'Estoque baixo'],
            ['out', 'Sem estoque'],
            ['inactive', 'Inativos'],
            ['all', 'Todos'],
          ] as const).map(([value, label]) => (
            <Pressable
              key={value}
              onPress={() => setFilter(value)}
              style={[styles.chip, filter === value && styles.chipSelected]}>
              <Text style={filter === value ? styles.chipTextSelected : undefined}>{label}</Text>
            </Pressable>
          ))}
        </View>
      </View>

      {loading ? (
        <ActivityIndicator style={styles.center} />
      ) : (
        <FlatList
          data={visible}
          keyExtractor={(p) => p.id}
          keyboardShouldPersistTaps="handled"
          refreshing={refreshing}
          onRefresh={handleRefresh}
          renderItem={({ item }) => {
            const low = item.ativo && item.current_stock <= item.minimum_stock
            const category = item.category_id ? categoryNames.get(item.category_id) : null
            return (
              <Pressable
                style={styles.row}
                onPress={() =>
                  router.push({ pathname: '/product/[id]', params: { id: item.id } })
                }>
                <View style={styles.rowMain}>
                  <Text style={[styles.name, !item.ativo && styles.inactive]}>
                    {item.nome}
                    {item.ativo ? '' : '  (inativo)'}
                  </Text>
                  <Text style={styles.muted}>
                    {category ?? 'Sem categoria'} · mínimo {item.minimum_stock}
                  </Text>
                </View>
                <View style={styles.rowStock}>
                  <Text style={[styles.stock, low && styles.low]}>
                    {formatStock(item.current_stock, item.pack_name, item.pack_size)}
                  </Text>
                  {low ? <Text style={styles.low}>Estoque baixo</Text> : null}
                  {item.ativo ? (
                    <Pressable
                      hitSlop={8}
                      onPress={() =>
                        router.push({
                          pathname: '/movement/new',
                          params: { productId: item.id, nome: item.nome },
                        })
                      }>
                      <Text style={styles.move}>Movimentar</Text>
                    </Pressable>
                  ) : null}
                </View>
              </Pressable>
            )
          }}
          ListEmptyComponent={
            <Text style={styles.empty}>
              {loadError ??
                (products.length === 0
                  ? 'Nenhum produto cadastrado.'
                  : 'Nenhum produto encontrado.')}
            </Text>
          }
          ListHeaderComponent={
            loadError && products.length > 0 ? (
              <Text style={styles.banner}>{loadError}</Text>
            ) : undefined
          }
        />
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  top: { padding: 16, paddingBottom: 8 },
  topLine: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
  input: {
    flex: 1,
    minWidth: 160,
    borderWidth: 1,
    borderColor: '#8885',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 16,
  },
  newButton: {
    backgroundColor: '#2f95dc',
    borderRadius: 8,
    paddingHorizontal: 18,
    paddingVertical: 12,
    flexShrink: 0,
  },
  newText: { fontWeight: '600' },
  filters: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 10,
  },
  chip: {
    borderWidth: 1,
    borderColor: '#8885',
    borderRadius: 24,
    paddingHorizontal: 12,
    minHeight: 36,
    justifyContent: 'center',
    flexShrink: 0,
  },
  chipSelected: { backgroundColor: '#2f95dc', borderColor: '#2f95dc' },
  chipTextSelected: { color: '#fff', fontWeight: '600' },
  muted: { opacity: 0.6, flexShrink: 1 },
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#8886',
  },
  rowMain: { flexGrow: 1, flexShrink: 1, minWidth: 160 },
  rowStock: { alignItems: 'flex-end', flexShrink: 0 },
  name: { fontSize: 16, fontWeight: '600' },
  inactive: { opacity: 0.5 },
  stock: { fontSize: 15 },
  move: { color: '#2f95dc', fontWeight: '600', paddingTop: 8 },
  low: { color: '#d33', fontWeight: '600' },
  banner: { color: '#d33', paddingHorizontal: 16, paddingBottom: 8 },
  center: { marginTop: 32 },
  empty: { textAlign: 'center', opacity: 0.6, marginTop: 32, paddingHorizontal: 16 },
})
