import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet } from 'react-native';

import { Text, View } from '@/components/Themed';
import { useAuth } from '@/features/auth/AuthProvider';
import { listLowStock, type LowStockProduct } from '@/features/products/api';

const ROLE_LABEL = { admin: 'Administrador', manager: 'Gerente' } as const;

export default function HomeScreen() {
  const { profile, signOut } = useAuth();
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
                params: { productId: item.id!, nome: item.nome! },
              })
            }>
            <Text style={styles.name}>{item.nome}</Text>
            <Text style={styles.low}>
              {item.current_stock} un. · mínimo {item.minimum_stock}
            </Text>
          </Pressable>
        )}
        ListFooterComponent={
          <Pressable style={styles.button} onPress={() => void signOut()}>
            <Text style={styles.buttonText} lightColor="#fff" darkColor="#fff">
              Sair
            </Text>
          </Pressable>
        }
      />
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
  button: {
    margin: 24,
    alignSelf: 'center',
    backgroundColor: '#d33',
    borderRadius: 8,
    paddingVertical: 12,
    paddingHorizontal: 32,
  },
  buttonText: { fontWeight: '600' },
});
