import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type PropsWithChildren,
} from 'react'
import { API_ORIGIN, createApiClient } from '@/lib/api'
import { secureSession } from '@/auth/secureSession'
import { invalidateSessionGeneration } from '@/auth/sessionGeneration'
import { cacheKeys, cacheStorage } from '@/cache/cacheStorage'
import { isTransientError } from '@/cache/network'
import { normalizeServerOrigin } from './server'
import { serverStorage } from './serverStorage'

export type MobileConfig = {
  apiVersion: string
  capabilities: Record<string, boolean>
}

type ServerContextValue = {
  origin: string | null
  config: MobileConfig | null
  isLoading: boolean
  isReachable: boolean
  error: string | null
  selectServer: (nextOrigin: string) => Promise<void>
  resetToDefault: () => Promise<void>
  recheckServer: () => Promise<boolean>
}

const ServerContext = createContext<ServerContextValue | null>(null)

async function verifyServerConfig(origin: string): Promise<MobileConfig> {
  const client = createApiClient(origin, async () => '')
  const cfg = await client.config()
  if (!cfg || cfg.apiVersion !== '1') {
    throw new Error('This server does not support Wanderwheel mobile API v1.')
  }
  return cfg
}

export function ServerProvider({ children }: PropsWithChildren) {
  const [origin, setOrigin] = useState<string | null>(null)
  const [config, setConfig] = useState<MobileConfig | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [isReachable, setIsReachable] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    void serverStorage
      .get()
      .then(async (saved) => {
        const candidate = saved ? normalizeServerOrigin(saved) : normalizeServerOrigin(API_ORIGIN)
        if (!cancelled) setOrigin(candidate)
        try {
          const checked = await verifyServerConfig(candidate)
          await cacheStorage.set(cacheKeys.serverConfig(candidate), checked).catch(() => {})
          if (!cancelled) {
            setConfig(checked)
            setIsReachable(true)
            setError(null)
          }
        } catch (cause) {
          if (isTransientError(cause)) {
            const cached = await cacheStorage
              .get<MobileConfig>(cacheKeys.serverConfig(candidate))
              .catch(() => null)
            if (!cancelled) {
              setIsReachable(false)
              if (cached?.value) {
                setConfig(cached.value)
                setError(null)
                return
              }
            }
          }
          if (!cancelled && saved) {
            setError('Server compatibility could not be verified. Reconnect or continue in demo mode.')
          }
        }
      })
      .catch(() => {
        if (!cancelled) {
          setOrigin(API_ORIGIN)
        }
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [])

  const selectServer = useCallback(
    async (value: string) => {
      const next = normalizeServerOrigin(value)
      const checked = await verifyServerConfig(next)
      if (origin !== next) {
        invalidateSessionGeneration()
        await secureSession.clear()
      }
      await serverStorage.set(next)
      await cacheStorage.set(cacheKeys.serverConfig(next), checked).catch(() => {})
      setOrigin(next)
      setConfig(checked)
      setIsReachable(true)
      setError(null)
    },
    [origin],
  )

  const resetToDefault = useCallback(async () => {
    await serverStorage.clear()
    const next = normalizeServerOrigin(API_ORIGIN)
    invalidateSessionGeneration()
    await secureSession.clear()
    setOrigin(next)
    try {
      const checked = await verifyServerConfig(next)
      await cacheStorage.set(cacheKeys.serverConfig(next), checked).catch(() => {})
      setConfig(checked)
      setIsReachable(true)
      setError(null)
    } catch (cause) {
      setIsReachable(false)
      if (isTransientError(cause)) {
        const cached = await cacheStorage
          .get<MobileConfig>(cacheKeys.serverConfig(next))
          .catch(() => null)
        if (cached?.value) {
          setConfig(cached.value)
          setError(null)
          return
        }
      }
      setConfig(null)
    }
  }, [])

  const recheckServer = useCallback(async (): Promise<boolean> => {
    if (!origin) return false
    try {
      const checked = await verifyServerConfig(origin)
      await cacheStorage.set(cacheKeys.serverConfig(origin), checked).catch(() => {})
      setConfig(checked)
      setIsReachable(true)
      setError(null)
      return true
    } catch {
      setIsReachable(false)
      return false
    }
  }, [origin])

  const value = useMemo(
    () => ({
      origin,
      config,
      isLoading,
      isReachable,
      error,
      selectServer,
      resetToDefault,
      recheckServer,
    }),
    [origin, config, isLoading, isReachable, error, selectServer, resetToDefault, recheckServer],
  )

  return <ServerContext.Provider value={value}>{children}</ServerContext.Provider>
}

export function useServer() {
  const value = useContext(ServerContext)
  if (!value) throw new Error('useServer must be inside ServerProvider')
  return value
}
