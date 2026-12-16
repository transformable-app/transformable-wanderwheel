import type { BasePayload } from 'payload'

export type JellyfinNowPlaying = {
  title: string
  artist?: string
  album?: string
  albumArtist?: string
  year?: number
  serverLabel: string
  client?: string
  source: 'jellyfin'
}

type JellyfinServerConfig = {
  label?: string | null
  baseUrl?: string | null
  apiKey?: string | null
  jellyfinUserId?: string | null
  clientFilter?: string | null
}

type JellyfinSettingsDoc = {
  enabled?: boolean | null
  servers?: JellyfinServerConfig[] | null
}

export async function hasJellyfinConfigured(payload: BasePayload): Promise<boolean> {
  try {
    const doc = (await payload.findGlobal({
      slug: 'jellyfin-settings' as any,
      overrideAccess: true,
    })) as JellyfinSettingsDoc | null
    if (!doc?.enabled || !Array.isArray(doc.servers)) return false
    return doc.servers.some((s) => Boolean(s.baseUrl?.trim() && s.apiKey?.trim()))
  } catch {
    return false
  }
}

function normalizeBaseUrl(raw: string): string | null {
  try {
    const url = new URL(raw.trim())
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null
    return url.toString().replace(/\/$/, '')
  } catch {
    return null
  }
}

export async function fetchJellyfinNowPlaying(
  payload: BasePayload,
  signal?: AbortSignal,
): Promise<JellyfinNowPlaying | null> {
  let settings: JellyfinSettingsDoc | null = null
  try {
    settings = (await payload.findGlobal({
      slug: 'jellyfin-settings' as any,
      overrideAccess: true,
    })) as JellyfinSettingsDoc | null
  } catch {
    return null
  }

  if (!settings?.enabled || !Array.isArray(settings.servers) || settings.servers.length === 0) {
    return null
  }

  for (const server of settings.servers) {
    const baseUrl = server.baseUrl ? normalizeBaseUrl(server.baseUrl) : null
    const apiKey = server.apiKey?.trim()
    if (!baseUrl || !apiKey) continue

    const allowedClients = (server.clientFilter ?? 'Finamp')
      .split(',')
      .map((c) => c.trim().toLowerCase())
      .filter(Boolean)
    const userFilter = server.jellyfinUserId?.trim() || null

    try {
      const timeout = AbortSignal.timeout(2500)
      const combinedSignal = signal ? AbortSignal.any([signal, timeout]) : timeout
      const res = await fetch(`${baseUrl}/Sessions`, {
        method: 'GET',
        signal: combinedSignal,
        headers: {
          'X-Emby-Token': apiKey,
          Accept: 'application/json',
        },
      })
      if (!res.ok) continue
      const sessions = (await res.json()) as any[]
      if (!Array.isArray(sessions)) continue

      for (const session of sessions) {
        const item = session?.NowPlayingItem
        if (!item || item?.Type !== 'Audio') continue
        if (session?.PlayState?.IsPaused === true) continue
        if (userFilter && String(session?.UserId || '') !== userFilter) continue

        const clientName = String(session?.Client || '').trim()
        if (
          allowedClients.length > 0 &&
          !allowedClients.some((allowed) => clientName.toLowerCase().includes(allowed))
        ) {
          continue
        }

        const title = String(item?.Name || '').trim()
        if (!title) continue

        const artists = Array.isArray(item?.Artists)
          ? item.Artists.map((a: unknown) => String(a).trim()).filter(Boolean)
          : []
        const artist = artists.length > 0 ? artists.join(', ') : undefined
        const album = item?.Album ? String(item.Album).trim() : undefined
        const albumArtist = item?.AlbumArtist ? String(item.AlbumArtist).trim() : undefined
        const year =
          typeof item?.ProductionYear === 'number' && Number.isFinite(item.ProductionYear)
            ? item.ProductionYear
            : undefined

        return {
          title: title.slice(0, 140),
          ...(artist ? { artist: artist.slice(0, 140) } : {}),
          ...(album ? { album: album.slice(0, 140) } : {}),
          ...(albumArtist ? { albumArtist: albumArtist.slice(0, 140) } : {}),
          ...(year ? { year } : {}),
          serverLabel: String(server.label || 'Jellyfin').trim().slice(0, 80),
          ...(clientName ? { client: clientName.slice(0, 80) } : {}),
          source: 'jellyfin',
        }
      }
    } catch {
      // Try next configured server
      continue
    }
  }

  return null
}
