import { useFocusEffect } from 'expo-router'
import { useCallback, useEffect, useRef, useState } from 'react'
import { ActivityIndicator, FlatList, Pressable, StyleSheet, TextInput } from 'react-native'

import { Text, View } from '@/components/Themed'
import { useColorScheme } from '@/components/useColorScheme'
import Colors from '@/constants/Colors'
import {
  cancelMovement,
  listMovements,
  movementErrorMessage,
  TYPE_LABEL,
  updateMovement,
  type Direction,
  type Movement,
} from '@/features/movements/api'
import { parseInteger } from '@/features/products/format'
import {
  listCommercialTransactions,
  type CommercialTransaction,
} from '@/features/transactions/api'
import { TransactionCard } from '@/features/transactions/TransactionCard'
import type { PeriodFilter } from '@/lib/dateRange'

const REASONS = ['Quantidade errada', 'Produto errado', 'Tipo errado', 'Lançamento duplicado']

const PAGE = 50
const PERIODS: { value: PeriodFilter; label: string }[] = [
  { value: 'all', label: 'Tudo' },
  { value: 'today', label: 'Hoje' },
  { value: 'yesterday', label: 'Ontem' },
  { value: '7d', label: '7 dias' },
  { value: '30d', label: '30 dias' },
]
const DIRECTIONS: { value: Direction | null; label: string }[] = [
  { value: null, label: 'Todas' },
  { value: 'in', label: 'Entradas' },
  { value: 'out', label: 'Saídas' },
]

function formatPrice(value: number | null) {
  if (value === null) return 'não registrado'
  return value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
}

export default function HistoryScreen() {
  const scheme = useColorScheme()
  const [items, setItems] = useState<Movement[] | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [refreshing, setRefreshing] = useState(false)
  const [open, setOpen] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [canceling, setCanceling] = useState<string | null>(null)
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [editing, setEditing] = useState<{
    id: string
    quantity: string
    description: string
    direction: Direction
  } | null>(null)

  const [tab, setTab] = useState<'operations' | 'movements'>('operations')
  const [transactions, setTransactions] = useState<CommercialTransaction[] | null>(null)
  const [txError, setTxError] = useState<string | null>(null)
  const [txHasMore, setTxHasMore] = useState(false)
  const [txLoadingMore, setTxLoadingMore] = useState(false)

  const [daysPeriod, setPeriod] = useState<PeriodFilter>('all')
  const period = daysPeriod
  const [direction, setDirection] = useState<Direction | null>(null)
  const [query, setQuery] = useState('')
  const [search, setSearch] = useState('')
  const [hasMore, setHasMore] = useState(false)
  const [loadingMore, setLoadingMore] = useState(false)
  // descarta respostas de filtros antigos
  const request = useRef(0)
  // quantos itens recarregar, para não perder a posição após uma correção
  const loaded = useRef(0)

  const load = useCallback(() => {
    const current = ++request.current
    const size = Math.min(1000, Math.max(PAGE, loaded.current))
    return listMovements({ period, direction, search }, 0, size)
      .then((data) => {
        if (current !== request.current) return
        loaded.current = data.length
        setItems(data)
        setHasMore(data.length === size)
        setLoadError(null)
        setError(null)
      })
      .catch(() => {
        if (current === request.current) {
          setLoadError('Não foi possível carregar o histórico. Puxe para tentar de novo.')
        }
      })
  }, [period, direction, search])

  const resetList = useCallback(() => {
    loaded.current = 0
    setItems(null)
    setHasMore(false)
    setOpen(null)
    setEditing(null)
    setCanceling(null)
  }, [])

  // espera o usuário parar de digitar antes de buscar
  useEffect(() => {
    const timer = setTimeout(() => {
      if (query.trim() === search) return
      resetList()
      setSearch(query.trim())
    }, 350)
    return () => clearTimeout(timer)
  }, [query, search, resetList])

  async function loadMore() {
    if (!items || !hasMore || loadingMore || loadError) return
    const current = request.current
    setLoadingMore(true)
    try {
      const data = await listMovements({ period, direction, search }, items.length, PAGE)
      if (current !== request.current) return
      // um lançamento novo desloca as páginas; evita repetir itens
      const known = new Set(items.map((m) => m.id))
      const next = [...items, ...data.filter((m) => !known.has(m.id))]
      loaded.current = next.length
      setItems(next)
      setHasMore(data.length === PAGE)
    } catch {
      setLoadError('Não foi possível carregar mais. Puxe para tentar de novo.')
    } finally {
      setLoadingMore(false)
    }
  }

  function filterChip<T>(value: T, label: string, selected: T, onSelect: (v: T) => void) {
    return (
      <Pressable
        key={label}
        onPress={() => {
          if (value === selected) return
          resetList()
          onSelect(value)
        }}
        style={[styles.chip, value === selected && styles.selected]}>
        <Text style={value === selected && styles.white}>{label}</Text>
      </Pressable>
    )
  }

  const loadTransactions = useCallback(() => {
    return listCommercialTransactions(period, 0, PAGE)
      .then((data) => {
        setTransactions(data)
        setTxHasMore(data.length === PAGE)
        setTxError(null)
      })
      .catch(() => {
        setTxError('Não foi possível carregar as operações. Puxe para tentar de novo.')
      })
  }, [period])

  async function loadMoreTransactions() {
    if (!transactions || !txHasMore || txLoadingMore || txError) return
    setTxLoadingMore(true)
    try {
      const data = await listCommercialTransactions(period, transactions.length, PAGE)
      const known = new Set(transactions.map((t) => t.id))
      setTransactions([...transactions, ...data.filter((t) => !known.has(t.id))])
      setTxHasMore(data.length === PAGE)
    } catch {
      setTxError('Não foi possível carregar mais operações.')
    } finally {
      setTxLoadingMore(false)
    }
  }

  useFocusEffect(
    useCallback(() => {
      if (tab === 'operations') {
        void loadTransactions()
      } else {
        void load()
      }
    }, [tab, loadTransactions, load])
  )

  async function refresh() {
    setRefreshing(true)
    if (tab === 'operations') {
      await loadTransactions()
    } else {
      await load()
    }
    setRefreshing(false)
  }

  // fecha o que estiver aberto em outro item e limpa o erro anterior
  function toggle(id: string) {
    if (busy) return
    setOpen(open === id ? null : id)
    setEditing(null)
    setCanceling(null)
    setError(null)
  }

  async function confirmCancel(id: string) {
    if (!reason.trim()) return setError('Informe o motivo do cancelamento.')
    setBusy(true)
    try {
      await cancelMovement(id, reason)
      setCanceling(null)
      load()
    } catch (e) {
      setError(movementErrorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  function startEdit(m: Movement) {
    setError(null)
    setCanceling(null)
    setEditing({
      id: m.id,
      quantity: String(m.quantity),
      description: m.description ?? '',
      direction: m.direction,
    })
  }

  async function saveEdit(m: Movement) {
    if (!editing) return
    const quantity = parseInteger(editing.quantity)
    if (!quantity) return setError('Informe uma quantidade maior que zero.')
    if (m.type === 'other' && !editing.description.trim()) {
      return setError('Descreva a movimentação.')
    }
    setBusy(true)
    try {
      await updateMovement({ ...editing, quantity })
      setEditing(null)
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
      <View style={styles.filters}>
        <View style={styles.chips}>
          {filterChip('operations' as const, 'Operações', tab, setTab)}
          {filterChip('movements' as const, 'Avulsas', tab, setTab)}
        </View>
        {tab === 'movements' ? (
          <TextInput style={[...inputStyle, styles.search]} value={query} onChangeText={setQuery}
            placeholder="Buscar por produto" placeholderTextColor="#888" autoCorrect={false} />
        ) : null}
        <View style={styles.chips}>
          {PERIODS.map((p) => filterChip(p.value, p.label, period, setPeriod))}
        </View>
        {tab === 'movements' ? (
          <View style={styles.chips}>
            {DIRECTIONS.map((d) => filterChip(d.value, d.label, direction, setDirection))}
          </View>
        ) : null}
      </View>
      {tab === 'operations' ? (
        <>
          {txError ? <Text style={[styles.error, styles.banner]}>{txError}</Text> : null}
          <FlatList
            data={transactions ?? []}
            refreshing={refreshing}
            onRefresh={refresh}
            onEndReached={() => void loadMoreTransactions()}
            onEndReachedThreshold={0.4}
            ListFooterComponent={txLoadingMore ? <ActivityIndicator style={styles.row} /> : undefined}
            keyExtractor={(t) => t.id}
            keyboardShouldPersistTaps="handled"
            ListEmptyComponent={
              txError ? undefined : transactions ? (
                <Text style={styles.row}>Nenhuma operação comercial no período.</Text>
              ) : (
                <ActivityIndicator style={styles.row} />
              )
            }
            renderItem={({ item }) => (
              <TransactionCard transaction={item} onChanged={() => void loadTransactions()} />
            )}
          />
        </>
      ) : (
      <>
      {loadError ? <Text style={[styles.error, styles.banner]}>{loadError}</Text> : null}
      <FlatList
        data={items ?? []}
        refreshing={refreshing}
        onRefresh={refresh}
        onEndReached={loadMore}
        onEndReachedThreshold={0.4}
        ListFooterComponent={loadingMore ? <ActivityIndicator style={styles.row} /> : undefined}
        keyExtractor={(m) => m.id}
        keyboardShouldPersistTaps="handled"
        ListEmptyComponent={
          loadError ? undefined : items ? (
            <Text style={styles.row}>Nenhuma movimentação.</Text>
          ) : (
            <ActivityIndicator style={styles.row} />
          )
        }
        renderItem={({ item }) => {
          const isOpen = open === item.id
          return (
            <Pressable
              style={styles.row}
              onPress={() => toggle(item.id)}
              disabled={editing?.id === item.id || canceling === item.id}
              accessibilityRole="button"
              accessibilityState={{ expanded: isOpen }}>
              <View style={styles.cardHeader}>
                <View style={styles.cardMain}>
                  <Text style={[styles.name, item.canceled_at && styles.canceled]}>
                    {item.products?.nome} {item.direction === 'in' ? '+' : '−'}{item.quantity}
                  </Text>
                  <Text style={styles.muted}>
                    {TYPE_LABEL[item.type]} · {new Date(item.created_at).toLocaleString('pt-BR')}
                    {item.updated_at ? ' · editada' : ''}
                  </Text>
                </View>
                <Text style={styles.chevron}>{isOpen ? '▴' : '▾'}</Text>
              </View>
              {item.description ? <Text>{item.description}</Text> : null}
              {item.canceled_at ? (
                <Text style={styles.error}>Cancelada: {item.cancel_reason}</Text>
              ) : null}
              {editing?.id === item.id ? (
                <View>
                  <TextInput style={inputStyle} value={editing.quantity} keyboardType="number-pad"
                    onChangeText={(quantity) => setEditing({ ...editing, quantity })} />
                  <TextInput style={inputStyle} value={editing.description}
                    placeholder="Descrição" placeholderTextColor="#888"
                    onChangeText={(description) => setEditing({ ...editing, description })} />
                  {item.type === 'adjustment' || item.type === 'other' ? (
                    <Pressable onPress={() => setEditing({
                      ...editing, direction: editing.direction === 'in' ? 'out' : 'in',
                    })}>
                      <Text style={styles.action}>
                        {editing.direction === 'in' ? 'Entrada' : 'Saída'} (tocar para trocar)
                      </Text>
                    </Pressable>
                  ) : null}
                  <Pressable onPress={() => void saveEdit(item)} disabled={busy}>
                    <Text style={styles.action}>Salvar</Text>
                  </Pressable>
                  <Pressable onPress={() => setEditing(null)} disabled={busy}>
                    <Text style={styles.action}>Voltar</Text>
                  </Pressable>
                </View>
              ) : canceling === item.id ? (
                <View>
                  <View style={styles.chips}>
                    {REASONS.map((r) => (
                      <Pressable key={r} onPress={() => setReason(r)}
                        style={[styles.chip, reason === r && styles.selected]}>
                        <Text style={reason === r && styles.white}>{r}</Text>
                      </Pressable>
                    ))}
                  </View>
                  <TextInput style={inputStyle} value={reason}
                    onChangeText={setReason} placeholder="Motivo" placeholderTextColor="#888" />
                  <Pressable onPress={() => void confirmCancel(item.id)} disabled={busy}>
                    <Text style={styles.error}>Confirmar cancelamento</Text>
                  </Pressable>
                  <Pressable onPress={() => setCanceling(null)} disabled={busy}>
                    <Text style={styles.action}>Voltar</Text>
                  </Pressable>
                </View>
              ) : isOpen ? (
                <View style={styles.details}>
                  <Text style={styles.muted}>
                    Preço cadastro (compra/un.): {formatPrice(item.unit_purchase_price)}
                  </Text>
                  <Text style={styles.muted}>
                    Preço cadastro (venda/un.): {formatPrice(item.unit_sale_price)}
                  </Text>
                  {!item.canceled_at ? (
                    <View style={styles.detailActions}>
                      <Pressable onPress={() => startEdit(item)} disabled={busy}>
                        <Text style={styles.action}>Editar</Text>
                      </Pressable>
                      <Pressable onPress={() => { setEditing(null); setCanceling(item.id); setReason('') }}>
                        <Text style={styles.error}>Cancelar movimentação</Text>
                      </Pressable>
                    </View>
                  ) : null}
                </View>
              ) : null}
              {error && isOpen ? <Text style={styles.error}>{error}</Text> : null}
            </Pressable>
          )
        }}
      />
      </>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  row: { padding: 16, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#8886' },
  name: { fontSize: 16, fontWeight: '600' },
  muted: { opacity: 0.6 },
  input: { borderWidth: 1, borderColor: '#8885', borderRadius: 8, padding: 10, marginTop: 8 },
  action: { color: '#2f95dc', paddingVertical: 14 },
  filters: { paddingHorizontal: 16, paddingBottom: 8 },
  search: { fontSize: 16 },
  canceled: { textDecorationLine: 'line-through', opacity: 0.5 },
  banner: { paddingHorizontal: 16 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 },
  chip: { borderWidth: 1, borderColor: '#8885', borderRadius: 24, paddingHorizontal: 14, minHeight: 44, justifyContent: 'center', flexShrink: 0 },
  selected: { backgroundColor: '#2f95dc', borderColor: '#2f95dc' },
  white: { color: '#fff' },
  error: { color: '#d33', paddingVertical: 8, paddingHorizontal: 2 },
  cardHeader: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  cardMain: { flex: 1, flexShrink: 1 },
  chevron: { opacity: 0.5, fontSize: 16, paddingTop: 2 },
  details: { marginTop: 8, paddingTop: 8, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: '#8884', gap: 4 },
  detailActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 16, marginTop: 4 },
})

