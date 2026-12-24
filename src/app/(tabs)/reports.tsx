import { useFocusEffect } from 'expo-router'
import { useCallback, useState } from 'react'
import { ActivityIndicator, Pressable, ScrollView, StyleSheet } from 'react-native'

import { Text, View } from '@/components/Themed'
import { TYPE_LABEL } from '@/features/movements/api'
import { movementTotals, stockValue, type TypeTotal } from '@/features/reports/api'

const PERIODS = [
  { days: 1, label: 'Hoje' },
  { days: 7, label: '7 dias' },
  { days: 30, label: '30 dias' },
]

export default function ReportsScreen() {
  const [days, setDays] = useState(7)
  const [data, setData] = useState<{ days: number; totals: TypeTotal[]; value: number } | null>(null)
  const [failed, setFailed] = useState(false)

  useFocusEffect(
    useCallback(() => {
      let active = true
      setFailed(false)
      Promise.all([movementTotals(days), stockValue()])
        .then(([totals, value]) => {
          if (active) setData({ days, totals, value })
        })
        .catch(() => {
          if (active) setFailed(true)
        })
      return () => {
        active = false
      }
    }, [days])
  )

  const current = data?.days === days ? data : null
  // saldo inicial é cadastro, não entrada do período
  const moved = current?.totals.filter((t) => t.type !== 'initial_balance') ?? []
  const sum = (key: 'in' | 'out') => moved.reduce((n, t) => n + t[key], 0)

  function line(label: string, value: string) {
    return (
      <View key={label} style={styles.line}>
        <Text>{label}</Text>
        <Text style={styles.value}>{value}</Text>
      </View>
    )
  }

  return (
    <ScrollView contentContainerStyle={styles.content}>
      <View style={styles.periods}>
        {PERIODS.map((p) => (
          <Pressable key={p.days} onPress={() => setDays(p.days)}
            style={[styles.chip, p.days === days && styles.selected]}>
            <Text style={p.days === days && styles.white}>{p.label}</Text>
          </Pressable>
        ))}
      </View>
      {failed ? (
        <Text>Não foi possível carregar o relatório. Troque o período ou reabra a aba.</Text>
      ) : !current ? (
        <ActivityIndicator />
      ) : (
        <>
          {line('Entradas (un.)', String(sum('in')))}
          {line('Saídas (un.)', String(sum('out')))}
          <Text style={styles.title}>Por tipo</Text>
          {moved.length === 0 ? <Text>Nenhuma movimentação no período.</Text> : null}
          {moved.map((t) =>
            line(
              TYPE_LABEL[t.type],
              [t.in ? `+${t.in}` : '', t.out ? `−${t.out}` : ''].filter(Boolean).join(' / ')
            )
          )}
          <Text style={styles.title}>Estoque atual</Text>
          {line(
            'Valor a preço de compra',
            current.value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
          )}
        </>
      )}
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 10 },
  periods: { flexDirection: 'row', gap: 8 },
  chip: { borderWidth: 1, borderColor: '#8885', borderRadius: 16, paddingHorizontal: 14, paddingVertical: 8 },
  selected: { backgroundColor: '#2f95dc', borderColor: '#2f95dc' },
  white: { color: '#fff', fontWeight: '600' },
  title: { fontSize: 17, fontWeight: '600', marginTop: 16 },
  line: { flexDirection: 'row', justifyContent: 'space-between' },
  value: { fontWeight: '600' },
})
