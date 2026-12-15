const PRIVATE_HTTP_HOSTS = /^(localhost|127\.0\.0\.1|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/

export function normalizeServerOrigin(raw: string): string {
  const trimmed = raw.trim()
  if (!trimmed) {
    throw new Error('Enter your Wanderwheel server URL.')
  }
  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`
  let parsed: URL
  try {
    parsed = new URL(withScheme)
  } catch {
    throw new Error('Enter a valid URL (for example, https://wanderwheel.example.com).')
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('Server URL must use https:// or http://.')
  }
  if (parsed.protocol === 'http:' && !__DEV__ && !PRIVATE_HTTP_HOSTS.test(parsed.hostname)) {
    throw new Error('Use https:// for remote Wanderwheel servers.')
  }
  return parsed.origin
}
