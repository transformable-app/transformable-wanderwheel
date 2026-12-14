export const normalizeLinkCheckUrl = (url: string): string => {
  const trimmed = url.trim()
  if (!trimmed) return ''

  try {
    const parsed = new URL(trimmed)
    let pathname = parsed.pathname

    if (pathname.length > 1 && pathname.endsWith('/')) {
      pathname = pathname.slice(0, -1)
    }

    return `${parsed.origin}${pathname}${parsed.search}${parsed.hash}`.toLowerCase()
  } catch {
    return trimmed.toLowerCase().replace(/\/$/, '')
  }
}

export const getIgnoredUrlSet = (ignoredUrls?: { url?: string | null }[] | null): Set<string> => {
  return new Set(
    (ignoredUrls ?? [])
      .map((item) => item.url?.trim())
      .filter((url): url is string => Boolean(url))
      .map((url) => normalizeLinkCheckUrl(url)),
  )
}

export const mergeIgnoredUrlsFromResults = ({
  currentIgnoredUrls,
  results,
}: {
  currentIgnoredUrls?: { url?: string | null; id?: string | null }[] | null
  results?: { ignored?: boolean | null; url?: string | null }[] | null
}): { url: string }[] => {
  const ignoredByNormalizedUrl = new Map<string, string>()

  for (const item of currentIgnoredUrls ?? []) {
    const url = item.url?.trim()
    if (!url) continue

    ignoredByNormalizedUrl.set(normalizeLinkCheckUrl(url), url)
  }

  const ignoredStateByNormalizedUrl = new Map<
    string,
    { hasExplicitFalse: boolean; hasExplicitTrue: boolean; url: string }
  >()

  for (const result of results ?? []) {
    const url = result.url?.trim()
    if (!url) continue

    const normalized = normalizeLinkCheckUrl(url)
    const state = ignoredStateByNormalizedUrl.get(normalized) ?? {
      hasExplicitFalse: false,
      hasExplicitTrue: false,
      url,
    }

    state.url = url

    if (result.ignored === true) {
      state.hasExplicitTrue = true
    } else if (result.ignored === false) {
      state.hasExplicitFalse = true
    }

    ignoredStateByNormalizedUrl.set(normalized, state)
  }

  for (const [normalized, state] of ignoredStateByNormalizedUrl) {
    if (state.hasExplicitTrue) {
      ignoredByNormalizedUrl.set(normalized, state.url)
    } else if (state.hasExplicitFalse) {
      ignoredByNormalizedUrl.delete(normalized)
    }
  }

  return Array.from(ignoredByNormalizedUrl.values()).map((url) => ({ url }))
}

export const isLinkCheckUrlIgnored = (url: string, ignoredUrls?: { url?: string | null }[] | null): boolean => {
  const normalized = normalizeLinkCheckUrl(url)
  if (!normalized) return false

  return getIgnoredUrlSet(ignoredUrls).has(normalized)
}
