import { useRouter } from 'expo-router'
import { useState } from 'react'
import { Pressable, StyleSheet } from 'react-native'

import { Text, View } from '@/components/Themed'
import { useAuth } from '@/features/auth/AuthProvider'

export default function MoreScreen() {
  const router = useRouter()
  const { signOut } = useAuth()
  const [leaving, setLeaving] = useState(false)

  return (
    <View style={styles.container}>
      <Pressable style={styles.row} onPress={() => router.push('/purchase')}>
        <Text style={styles.label}>Nova compra</Text>
      </Pressable>
      <Pressable style={styles.row} onPress={() => router.push('/customers')}>
        <Text style={styles.label}>Clientes e fiado</Text>
      </Pressable>
      <Pressable style={styles.row} onPress={() => router.push('/inventory')}>
        <Text style={styles.label}>Inventário físico</Text>
      </Pressable>
      <Pressable style={styles.row} onPress={() => router.push('/suppliers')}>
        <Text style={styles.label}>Fornecedores</Text>
      </Pressable>
      <Pressable style={styles.row} onPress={() => router.push('/shopping-list')}>
        <Text style={styles.label}>Lista de compras</Text>
      </Pressable>
      <Pressable style={styles.row} onPress={() => router.push('/categories')}>
        <Text style={styles.label}>Categorias</Text>
      </Pressable>
      <Pressable style={styles.row} onPress={() => router.push('/reports')}>
        <Text style={styles.label}>Relatórios</Text>
      </Pressable>
      {/* dois toques para não sair sem querer */}
      <Pressable style={styles.row} onPress={() => (leaving ? void signOut() : setLeaving(true))}>
        <Text style={[styles.label, styles.danger]}>
          {leaving ? 'Toque de novo para sair' : 'Sair'}
        </Text>
      </Pressable>
    </View>
  )
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  row: {
    minHeight: 56,
    justifyContent: 'center',
    paddingHorizontal: 16,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#8886',
  },
  label: { fontSize: 16 },
  danger: { color: '#d33' },
})
