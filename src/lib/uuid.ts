/** Gera um identificador UUID v4 único para idempotência de requisições. */
export function newUuid(): string {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const n = Math.floor(Math.random() * 16)
    return (c === 'x' ? n : (n % 4) + 8).toString(16)
  })
}
