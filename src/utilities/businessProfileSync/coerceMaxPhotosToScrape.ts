/** Coerces CMS / JSON values for Business Photos scrape/display caps (1–200). */
export const coerceMaxPhotosToScrape = (raw: unknown): number | undefined => {
  if (raw === null || raw === undefined) return undefined
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    const n = Math.floor(raw)
    if (n < 1) return undefined
    return Math.min(200, n)
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim()
    if (!trimmed) return undefined
    const n = Math.floor(Number.parseFloat(trimmed))
    if (!Number.isFinite(n) || n < 1) return undefined
    return Math.min(200, n)
  }
  return undefined
}
