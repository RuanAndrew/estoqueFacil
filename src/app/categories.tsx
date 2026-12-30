import { useEffect, useState } from 'react'
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  StyleSheet,
  Switch,
  TextInput,
} from 'react-native'

import { Text, View } from '@/components/Themed'
import { useColorScheme } from '@/components/useColorScheme'
import Colors from '@/constants/Colors'
import {
  categoryErrorMessage,
  createCategory,
  listCategories,
  sortCategories,
  updateCategory,
  type Category,
} from '@/features/categories/api'
import { CategoryRow } from '@/features/categories/CategoryRow'

export default function CategoriesScreen() {
  const scheme = useColorScheme()
  const [items, setItems] = useState<Category[]>([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)

  const [newName, setNewName] = useState('')
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [showInactive, setShowInactive] = useState(false)

  useEffect(() => {
    let cancelled = false
    listCategories()
      .then((data) => {
        if (cancelled) return
        setItems(data)
        setLoadError(null)
      })
      .catch(() => {
        if (!cancelled) setLoadError('Não foi possível carregar as categorias.')
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [])

  async function handleRefresh() {
    setRefreshing(true)
    try {
      setItems(await listCategories())
      setLoadError(null)
    } catch {
      setLoadError('Não foi possível carregar as categorias.')
    } finally {
      setRefreshing(false)
    }
  }

  async function handleAdd() {
    if (saving) return
    if (!newName.trim()) {
      setFormError('Informe o nome da categoria.')
      return
    }
    setSaving(true)
    setFormError(null)
    try {
      const created = await createCategory(newName)
      setItems((prev) => sortCategories([...prev, created]))
      setNewName('')
    } catch (e) {
      setFormError(categoryErrorMessage(e))
    } finally {
      setSaving(false)
    }
  }

  async function handleUpdate(
    id: string,
    changes: { nome?: string; ativo?: boolean }
  ): Promise<string | null> {
    try {
      const updated = await updateCategory(id, changes)
      setItems((prev) =>
        sortCategories(prev.map((c) => (c.id === id ? updated : c)))
      )
      return null
    } catch (e) {
      return categoryErrorMessage(e)
    }
  }

  const visible = showInactive ? items : items.filter((c) => c.ativo)

  return (
    <View style={styles.container}>
      <View style={styles.form}>
        <View style={styles.formLine}>
          <TextInput
            style={[styles.input, { color: Colors[scheme].text }]}
            placeholder="Nova categoria"
            placeholderTextColor="#888"
            value={newName}
            onChangeText={setNewName}
            editable={!saving}
            returnKeyType="done"
            onSubmitEditing={handleAdd}
          />
          <Pressable
            style={[styles.addButton, saving && styles.disabled]}
            onPress={handleAdd}
            disabled={saving}>
            {saving ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <Text style={styles.addText} lightColor="#fff" darkColor="#fff">
                Adicionar
              </Text>
            )}
          </Pressable>
        </View>
        {formError ? <Text style={styles.error}>{formError}</Text> : null}
        <View style={styles.toggle}>
          <Text style={styles.muted}>Mostrar inativas</Text>
          <Switch value={showInactive} onValueChange={setShowInactive} />
        </View>
      </View>

      {loading ? (
        <ActivityIndicator style={styles.center} />
      ) : (
        <FlatList
          data={visible}
          keyExtractor={(c) => c.id}
          renderItem={({ item }) => (
            <CategoryRow category={item} onSave={handleUpdate} />
          )}
          keyboardShouldPersistTaps="handled"
          refreshing={refreshing}
          onRefresh={handleRefresh}
          ListEmptyComponent={
            <Text style={styles.empty}>
              {loadError ?? 'Nenhuma categoria cadastrada.'}
            </Text>
          }
          ListHeaderComponent={
            loadError && items.length > 0 ? (
              <Text style={[styles.error, styles.banner]}>{loadError}</Text>
            ) : undefined
          }
        />
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  form: { padding: 16, paddingBottom: 8 },
  formLine: { flexDirection: 'row', alignItems: 'center' },
  input: {
    flex: 1,
    borderWidth: 1,
    borderColor: '#8885',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 16,
    marginRight: 8,
  },
  addButton: {
    backgroundColor: '#2f95dc',
    borderRadius: 8,
    paddingHorizontal: 16,
    paddingVertical: 12,
    minWidth: 104,
    alignItems: 'center',
  },
  addText: { fontWeight: '600' },
  disabled: { opacity: 0.6 },
  toggle: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    marginTop: 8,
  },
  muted: { opacity: 0.6, marginRight: 8 },
  error: { color: '#d33', marginTop: 8 },
  banner: { paddingHorizontal: 16, paddingBottom: 8 },
  center: { marginTop: 32 },
  empty: { textAlign: 'center', opacity: 0.6, marginTop: 32, paddingHorizontal: 16 },
})
