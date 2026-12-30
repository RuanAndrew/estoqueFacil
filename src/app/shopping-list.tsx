import { useFocusEffect, useRouter } from 'expo-router'
import { useCallback, useState } from 'react'
import { ActivityIndicator, FlatList, Pressable, StyleSheet } from 'react-native'

import { Text, View } from '@/components/Themed'
import { listLowStock, type LowStockProduct } from '@/features/products/api'

export default function ShoppingListScreen() {
  const router = useRouter()
  const [items, setItems] = useState<LowStockProduct[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  useFocusEffect(
    useCallback(() => {
      listLowStock()
        .then((data) => {
          setItems(data)
          setError(null)
        })
        .catch(() => setError('Não foi possível carregar a lista sugerida.'))
    }, [])
  )

  return (
    <View style={styles.container}>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <FlatList
        data={items ?? []}
        keyExtractor={(p) => p.id!}
        ListHeaderComponent={
          <Text style={styles.info}>
            Sugestão baseada em produtos com estoque atual menor ou igual ao mínimo. Esta lista não altera o saldo de estoque.
          </Text>
        }
        ListEmptyComponent={
          error ? undefined : items ? (
            <Text style={styles.empty}>Nenhum produto precisa de reposição agora.</Text>
          ) : (
            <ActivityIndicator style={styles.empty} />
          )
        }
        renderItem={({ item }) => {
          const suggested = Math.max(1, (item.minimum_stock ?? 0) - (item.current_stock ?? 0))
          return (
            <View style={styles.row}>
              <View style={styles.flex}>
                <Text style={styles.name}>{item.nome}</Text>
                <Text style={styles.muted}>
                  Atual: {item.current_stock} un. · Mínimo: {item.minimum_stock} un.
                </Text>
                <Text style={styles.suggested}>Sugestão: +{suggested} un.</Text>
              </View>
              <Pressable
                style={styles.buyBtn}
                onPress={() => router.push('/purchase')}>
                <Text style={styles.link}>Comprar</Text>
              </Pressable>
            </View>
          )
        }}
      />
    </View>
  )
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  flex: { flex: 1, flexShrink: 1 },
  info: { padding: 16, opacity: 0.7 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 16,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#8886',
    gap: 12,
  },
  name: { fontSize: 16, fontWeight: '600' },
  muted: { opacity: 0.65 },
  suggested: { fontWeight: '600', color: '#2f95dc', marginTop: 2 },
  buyBtn: { paddingHorizontal: 10, paddingVertical: 6 },
  link: { color: '#2f95dc', fontWeight: '600' },
  error: { color: '#d33', padding: 16 },
  empty: { textAlign: 'center', opacity: 0.6, marginTop: 32 },
})
