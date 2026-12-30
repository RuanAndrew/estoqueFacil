import { useFocusEffect } from 'expo-router'
import { useCallback, useState } from 'react'
import { ActivityIndicator, FlatList, Pressable, StyleSheet, TextInput } from 'react-native'

import { Text, View } from '@/components/Themed'
import { useColorScheme } from '@/components/useColorScheme'
import Colors from '@/constants/Colors'
import { movementErrorMessage } from '@/features/movements/api'
import { createSupplier, listSuppliers, type Supplier } from '@/features/suppliers/api'

export default function SuppliersScreen() {
  const scheme = useColorScheme()
  const [suppliers, setSuppliers] = useState<Supplier[] | null>(null)
  const [nome, setNome] = useState('')
  const [telefone, setTelefone] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(() => {
    listSuppliers()
      .then((data) => {
        setSuppliers(data)
        setError(null)
      })
      .catch(() => setError('Não foi possível carregar os fornecedores.'))
  }, [])

  useFocusEffect(
    useCallback(() => {
      load()
    }, [load])
  )

  async function handleAdd() {
    if (!nome.trim() || busy) return
    setBusy(true)
    setError(null)
    try {
      await createSupplier({ nome, telefone })
      setNome('')
      setTelefone('')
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
      <View style={styles.form}>
        <TextInput
          style={inputStyle}
          value={nome}
          onChangeText={setNome}
          placeholder="Nome do fornecedor"
          placeholderTextColor="#888"
        />
        <TextInput
          style={inputStyle}
          value={telefone}
          onChangeText={setTelefone}
          placeholder="Telefone (opcional)"
          placeholderTextColor="#888"
          keyboardType="phone-pad"
        />
        <Pressable style={styles.button} disabled={busy} onPress={() => void handleAdd()}>
          <Text style={styles.white}>Cadastrar fornecedor</Text>
        </Pressable>
        {error ? <Text style={styles.error}>{error}</Text> : null}
      </View>
      <FlatList
        data={suppliers ?? []}
        keyExtractor={(s) => s.id}
        ListEmptyComponent={
          suppliers ? (
            <Text style={styles.empty}>Nenhum fornecedor cadastrado.</Text>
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
    </View>
  )
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  form: { padding: 16, gap: 8 },
  input: { borderWidth: 1, borderColor: '#8885', borderRadius: 8, paddingHorizontal: 12, paddingVertical: 10, fontSize: 16 },
  button: { backgroundColor: '#2f95dc', borderRadius: 8, minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  white: { color: '#fff', fontWeight: '600' },
  row: { padding: 16, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#8886', gap: 2 },
  name: { fontSize: 16, fontWeight: '600' },
  muted: { opacity: 0.65 },
  error: { color: '#d33', paddingTop: 4 },
  empty: { textAlign: 'center', opacity: 0.6, marginTop: 32 },
})
