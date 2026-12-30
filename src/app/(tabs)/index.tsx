import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet } from 'react-native';

import { Text, View } from '@/components/Themed';
import { useAuth } from '@/features/auth/AuthProvider';
import { listLowStock, type LowStockProduct } from '@/features/products/api';

const ROLE_LABEL = { admin: 'Administrador', manager: 'Gerente' } as const;

export default function HomeScreen() {
  const { profile } = useAuth();
  const router = useRouter();
  const [items, setItems] = useState<LowStockProduct[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      setItems(await listLowStock());
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load])
  );

  async function refresh() {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }

  return (
    <View style={styles.container}>
      <FlatList
        data={items ?? []}
        keyExtractor={(p) => p.id!}
        refreshing={refreshing}
        onRefresh={refresh}
        ListHeaderComponent={
          <View style={styles.header}>
            <Text style={styles.title}>Olá, {profile?.nome}</Text>
            {profile ? <Text style={styles.muted}>{ROLE_LABEL[profile.role]}</Text> : null}
            <Text style={styles.section}>
              Estoque baixo{items ? ` (${items.length})` : ''}
            </Text>
            {failed ? (
              <Text style={styles.low}>Não foi possível atualizar. Puxe para tentar de novo.</Text>
            ) : null}
          </View>
        }
        ListEmptyComponent={
          failed ? undefined : items ? (
            <Text style={styles.header}>Nenhum produto abaixo do mínimo.</Text>
          ) : (
            <ActivityIndicator />
          )
        }
        renderItem={({ item }) => (
          <Pressable
            style={styles.row}
            onPress={() =>
              router.push({
                pathname: '/movement/new',
                params: { productId: item.id!, nome: item.nome!, mode: 'in' },
              })
            }>
            <Text style={styles.name}>{item.nome}</Text>
            <Text style={styles.low}>
              {item.current_stock} un. · mínimo {item.minimum_stock}
            </Text>
          </Pressable>
        )}
      />
      <View style={styles.actions}>
        <Pressable
          accessibilityRole="button"
          style={[styles.primaryBtn, styles.secondaryBtn]}
          onPress={() => router.push('/purchase')}>
          <Text style={styles.secondaryBtnText}>Nova compra</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          style={styles.primaryBtn}
          onPress={() => router.push('/sale')}>
          <Text style={styles.primaryBtnText} lightColor="#fff" darkColor="#fff">
            Nova venda
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { padding: 16 },
  title: { fontSize: 20, fontWeight: 'bold' },
  muted: { opacity: 0.6 },
  section: { fontSize: 17, fontWeight: '600', marginTop: 20 },
  row: {
    padding: 16,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#8886',
  },
  name: { fontSize: 16, fontWeight: '600' },
  low: { color: '#d33' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, padding: 16 },
  primaryBtn: {
    flexGrow: 1,
    minWidth: 140,
    minHeight: 52,
    borderRadius: 8,
    backgroundColor: '#2f95dc',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  primaryBtnText: { fontSize: 16, fontWeight: '600' },
  secondaryBtn: { backgroundColor: 'transparent', borderWidth: 1, borderColor: '#2f95dc' },
  secondaryBtnText: { fontSize: 16, fontWeight: '600', color: '#2f95dc' },
});
