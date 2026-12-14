export const normalizeSiteUrl = (value: string): string => {
  const trimmed = value.trim()
  if (!trimmed) {
    throw new Error('Site URL is required')
  }

  const withProtocol = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`

  try {
    const url = new URL(withProtocol)
    return `${url.origin}${url.pathname === '/' ? '' : url.pathname.replace(/\/+$/, '')}`
  } catch {
    throw new Error(`Invalid site URL: ${value}`)
  }
}
