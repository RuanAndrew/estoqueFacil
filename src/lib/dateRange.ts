/** Fuso horário operacional da CR Adega (Olinda, PE). */
export const STORE_TIMEZONE = 'America/Recife'

export type PeriodFilter = 'all' | 'today' | 'yesterday' | '7d' | '30d'

export type DateRange = {
  /** Início do intervalo (inclusive), em ISO UTC. */
  from: string
  /** Fim do intervalo (exclusivo), em ISO UTC. Omitido para intervalos abertos até agora. */
  to?: string
}

const DAY_MS = 24 * 60 * 60 * 1000

/**
 * Converte uma data civil (AAAA-MM-DD) no fuso da loja (America/Recife, UTC-03:00)
 * para o instante UTC correspondente à meia-noite local.
 */
function startOfStoreDay(date: Date, dayOffset = 0): Date {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: STORE_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date)
  const y = Number(parts.find((p) => p.type === 'year')?.value)
  const m = Number(parts.find((p) => p.type === 'month')?.value)
  const d = Number(parts.find((p) => p.type === 'day')?.value)
  // America/Recife (PE) é UTC-3 fixo (sem horário de verão)
  const baseUtcMs = Date.UTC(y, m - 1, d, 3, 0, 0, 0)
  return new Date(baseUtcMs + dayOffset * DAY_MS)
}

/**
 * Retorna o intervalo temporal semiaberto [from, to) no fuso da loja (America/Recife).
 * Para 'yesterday', cobre exatamente [início de ontem, início de hoje).
 */
export function getPeriodRange(period: PeriodFilter, now = new Date()): DateRange | null {
  if (period === 'all') return null
  if (period === 'yesterday') {
    return {
      from: startOfStoreDay(now, -1).toISOString(),
      to: startOfStoreDay(now, 0).toISOString(),
    }
  }
  const offset = period === 'today' ? 0 : period === '7d' ? -6 : -29
  return { from: startOfStoreDay(now, offset).toISOString() }
}
