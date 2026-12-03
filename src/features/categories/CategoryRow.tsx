import { useState } from 'react'
import { ActivityIndicator, Pressable, StyleSheet, TextInput } from 'react-native'

import { Text, View } from '@/components/Themed'
import { useColorScheme } from '@/components/useColorScheme'
import Colors from '@/constants/Colors'

import type { Category } from './api'

type Props = {
  category: Category
  /** retorna a mensagem de erro, ou null em caso de sucesso */
  onSave: (
    id: string,
    changes: { nome?: string; ativo?: boolean }
  ) => Promise<string | null>
}

export function CategoryRow({ category, onSave }: Props) {
  const scheme = useColorScheme()
  const [editing, setEditing] = useState(false)
  const [name, setName] = useState(category.nome)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function run(changes: { nome?: string; ativo?: boolean }) {
    setBusy(true)
    setError(null)
    const message = await onSave(category.id, changes)
    setBusy(false)
    if (message) {
      setError(message)
      return false
    }
    return true
  }

  async function handleSaveName() {
    const trimmed = name.trim()
    if (!trimmed) {
      setError('Informe o nome da categoria.')
      return
    }
    if (trimmed === category.nome) {
      setEditing(false)
      return
    }
    if (await run({ nome: trimmed })) setEditing(false)
  }

  function startEditing() {
    setName(category.nome)
    setError(null)
    setEditing(true)
  }

  if (editing) {
    return (
      <View style={styles.row}>
        <TextInput
          style={[styles.input, { color: Colors[scheme].text }]}
          value={name}
          onChangeText={setName}
          autoFocus
          editable={!busy}
          returnKeyType="done"
          onSubmitEditing={handleSaveName}
        />
        {error ? <Text style={styles.error}>{error}</Text> : null}
        <View style={styles.actions}>
          <Pressable onPress={handleSaveName} disabled={busy} style={styles.action}>
            {busy ? <ActivityIndicator /> : <Text style={styles.link}>Salvar</Text>}
          </Pressable>
          <Pressable onPress={() => setEditing(false)} disabled={busy} style={styles.action}>
            <Text style={styles.muted}>Cancelar</Text>
          </Pressable>
        </View>
      </View>
    )
  }

  return (
    <View style={styles.row}>
      <View style={styles.line}>
        <Text style={[styles.name, !category.ativo && styles.inactive]}>
          {category.nome}
          {category.ativo ? '' : '  (inativa)'}
        </Text>
        <View style={styles.actions}>
          <Pressable onPress={startEditing} disabled={busy} style={styles.action}>
            <Text style={styles.link}>Editar</Text>
          </Pressable>
          <Pressable
            onPress={() => void run({ ativo: !category.ativo })}
            disabled={busy}
            style={styles.action}>
            {busy ? (
              <ActivityIndicator />
            ) : (
              <Text style={styles.muted}>{category.ativo ? 'Desativar' : 'Reativar'}</Text>
            )}
          </Pressable>
        </View>
      </View>
      {error ? <Text style={styles.error}>{error}</Text> : null}
    </View>
  )
}

const styles = StyleSheet.create({
  row: {
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#8886',
  },
  line: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  name: { fontSize: 16, flexShrink: 1 },
  inactive: { opacity: 0.5 },
  actions: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end' },
  action: { paddingHorizontal: 10, paddingVertical: 6 },
  link: { color: '#2f95dc', fontWeight: '600' },
  muted: { opacity: 0.6 },
  input: {
    borderWidth: 1,
    borderColor: '#8885',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 16,
  },
  error: { color: '#d33', marginTop: 6 },
})
