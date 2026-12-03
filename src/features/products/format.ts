/** Saldo sempre em unidades; mostra a conversão em embalagem quando houver. */
export function formatStock(
  stock: number,
  packName: string | null,
  packSize: number | null
): string {
  if (!packName || !packSize || stock < packSize) return `${stock} un.`
  const packs = Math.floor(stock / packSize)
  const rest = stock % packSize
  return `${stock} un. (${packs}× ${packName}${rest ? ` + ${rest} un.` : ''})`
}

/** "12,50" ou "12.50" -> 12.5. Vazio -> 0. Inválido -> null. */
export function parseMoney(text: string): number | null {
  const t = text.trim().replace(',', '.')
  if (t === '') return 0
  if (!/^\d{1,10}(\.\d{1,2})?$/.test(t)) return null
  return Number(t)
}

/** Inteiro não negativo. Vazio -> 0. Inválido -> null. */
export function parseInteger(text: string): number | null {
  const t = text.trim()
  if (t === '') return 0
  return /^\d{1,9}$/.test(t) ? Number(t) : null
}

export function moneyToInput(value: number): string {
  return value.toFixed(2).replace('.', ',')
}

export function normalizeText(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
}
