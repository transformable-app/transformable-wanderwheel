import canUseDOM from './canUseDOM'

/**
 * Read env without static `process.env.NEXT_PUBLIC_*` access so Next.js does not
 * replace values with build-time literals (Docker build often uses localhost).
 */
function pickEnv(name: string): string | undefined {
  if (typeof process === 'undefined') return undefined
  const value = Reflect.get(process.env, name)
  return typeof value === 'string' ? value.trim() : undefined
}

function pickFirstEnv(...names: string[]): string | undefined {
  for (const name of names) {
    const value = pickEnv(name)
    if (value) return value
  }
}

/**
 * Public site URL from explicit runtime env only. Lowercase aliases are accepted
 * for Docker/hosting UIs that preserve the user's typed variable name.
 */
export function getConfiguredPublicSiteURL(): string | undefined {
  return pickFirstEnv(
    'SERVER_URL',
    'server_url',
    'NEXT_PUBLIC_SERVER_URL',
    'next_public_server_url',
  )?.replace(/\/+$/, '')
}

/**
 * Public site URL from runtime environment only (no request headers).
 * Prefer `SERVER_URL`, then `NEXT_PUBLIC_SERVER_URL`, then Vercel, then the
 * production default, then localhost.
 */
export function getRuntimePublicSiteURL(): string {
  const configured = getConfiguredPublicSiteURL()
  const vercel = pickEnv('VERCEL_PROJECT_PRODUCTION_URL')
  const raw =
    configured ||
    (vercel ? `https://${vercel}` : '') ||
    'https://wanderwheel.formable.app' ||
    'http://localhost:3000'

  return raw.replace(/\/+$/, '') || 'http://localhost:3000'
}

/** Same as {@link getRuntimePublicSiteURL} — kept for existing imports. */
export const getServerSideURL = () => getRuntimePublicSiteURL()

export const getClientSideURL = () => {
  if (canUseDOM) {
    const protocol = window.location.protocol
    const domain = window.location.hostname
    const port = window.location.port

    return `${protocol}//${domain}${port ? `:${port}` : ''}`
  }

  const vercel = pickEnv('VERCEL_PROJECT_PRODUCTION_URL')
  if (vercel) {
    return `https://${vercel}`
  }

  return getConfiguredPublicSiteURL() || ''
}
