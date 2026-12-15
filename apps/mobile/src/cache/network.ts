import { MobileError } from '@web/lib/wanderwheel/client'

export function isNetworkError(err: unknown): boolean {
  if (err instanceof MobileError) return false
  if (err instanceof TypeError) return true
  if (err instanceof Error) {
    if (err.name === 'AbortError') return false
    const msg = err.message.toLowerCase()
    return (
      msg.includes('network request failed') ||
      msg.includes('failed to fetch') ||
      msg.includes('networkerror') ||
      msg.includes('network error') ||
      msg.includes('timed out') ||
      msg.includes('timeout') ||
      msg.includes('econnrefused') ||
      msg.includes('enotfound') ||
      msg.includes('offline') ||
      msg.includes('internet connection appears to be offline')
    )
  }
  return false
}

export function isTransientError(err: unknown): boolean {
  if (isNetworkError(err)) return true
  if (err instanceof MobileError && err.status >= 500) return true
  return false
}

export async function checkServerReachable(origin: string, timeoutMs = 4000): Promise<boolean> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const res = await fetch(`${origin.replace(/\/$/, '')}/api/mobile/v1/config`, {
      method: 'GET',
      signal: controller.signal,
    })
    return res.ok
  } catch {
    return false
  } finally {
    clearTimeout(timer)
  }
}
