import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type PropsWithChildren,
} from 'react'
import { MobileError, type MobileSession } from '@web/lib/wanderwheel/client'
import { createApiClient } from '@/lib/api'
import { useServer } from '@/config/ServerProvider'
import { demoStorage } from '@/config/serverStorage'
import { CACHE_PREFIX, cacheKeys, cacheStorage } from '@/cache/cacheStorage'
import { isTransientError } from '@/cache/network'
import { secureSession } from './secureSession'
import { clearSessionData } from './sessionCleanup'
import {
  invalidateSessionGeneration,
  sessionGeneration,
  subscribeSessionChanges,
} from './sessionGeneration'
import { activateReminderScope } from '@/lib/reminders'
import { reminderScopeKey } from '@/lib/reminderSchedule'

async function clearUserCache() {
  await Promise.all([
    cacheStorage.clearPrefix(`${CACHE_PREFIX}session:`),
    cacheStorage.clearPrefix(`${CACHE_PREFIX}trip:`),
    cacheStorage.clearPrefix(`${CACHE_PREFIX}day:`),
    cacheStorage.clearPrefix(`${CACHE_PREFIX}queue:`),
  ]).catch(() => {})
}

type AuthContextValue = {
  session: MobileSession | null
  token: string | null
  isDemoMode: boolean
  isLoading: boolean
  error: string | null
  signIn: (email: string, password: string) => Promise<void>
  signOut: () => Promise<void>
  enterDemoMode: () => Promise<void>
  exitDemoMode: () => Promise<void>
  refresh: () => Promise<void>
}

const AuthContext = createContext<AuthContextValue | null>(null)

export function AuthProvider({ children }: PropsWithChildren) {
  const { origin, config, isLoading: serverLoading } = useServer()
  const [session, setSession] = useState<MobileSession | null>(null)
  const [token, setToken] = useState<string | null>(null)
  const [isDemoMode, setIsDemoMode] = useState(false)
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (serverLoading || isLoading) return
    const scope = origin && session?.id && !isDemoMode ? reminderScopeKey(origin, session.id) : null
    void activateReminderScope(scope)
  }, [origin, session?.id, isDemoMode, isLoading, serverLoading])

  useEffect(() => {
    return subscribeSessionChanges(() => {
      setSession(null)
      setToken(null)
    })
  }, [])

  const signOut = useCallback(async () => {
    invalidateSessionGeneration()
    setSession(null)
    setToken(null)
    setIsDemoMode(false)
    await clearSessionData({
      clearToken: secureSession.clear,
      clearDemo: () => demoStorage.set(false),
    })
    await clearUserCache()
  }, [])

  useEffect(() => {
    if (serverLoading) return
    let cancelled = false
    const generation = sessionGeneration()
    const isCurrent = () => !cancelled && generation === sessionGeneration()

    setSession(null)
    setToken(null)
    setError(null)
    setIsLoading(true)

    void Promise.all([secureSession.get(), demoStorage.get()])
      .then(async ([savedToken, savedDemo]) => {
        if (!isCurrent()) return
        if (savedToken && origin && config) {
          try {
            const client = createApiClient(origin, async () => savedToken)
            const nextSession = await client.me()
            await cacheStorage.set(cacheKeys.session(origin), nextSession).catch(() => {})
            if (isCurrent()) {
              setSession(nextSession)
              setToken(savedToken)
              setIsDemoMode(false)
            }
            return
          } catch (cause) {
            if (cause instanceof MobileError && cause.status === 401) {
              await secureSession.clear()
              await clearUserCache()
              if (isCurrent()) setError('Your session expired. Sign in again.')
            } else if (isTransientError(cause)) {
              const cached = await cacheStorage
                .get<MobileSession>(cacheKeys.session(origin))
                .catch(() => null)
              if (cached?.value && isCurrent()) {
                setSession(cached.value)
                setToken(savedToken)
                setIsDemoMode(false)
                return
              }
              if (isCurrent()) {
                setError(cause instanceof Error ? cause.message : 'Session could not be restored.')
              }
            } else if (isCurrent()) {
              setError(cause instanceof Error ? cause.message : 'Session could not be restored.')
            }
          }
        }
        if (isCurrent() && savedDemo) {
          setIsDemoMode(true)
        }
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [origin, config, serverLoading])

  const signIn = useCallback(
    async (email: string, password: string) => {
      if (!origin || !config) {
        throw new Error('Connect to a compatible Wanderwheel server first.')
      }
      const generation = sessionGeneration()
      const unauthClient = createApiClient(origin, async () => '')
      const loginResult = await unauthClient.login(email, password)
      if (!loginResult?.token) {
        throw new Error('Sign-in did not return a session token.')
      }
      const authedClient = createApiClient(origin, async () => loginResult.token)
      const nextSession = await authedClient.me()
      if (generation !== sessionGeneration()) return
      await secureSession.set(loginResult.token)
      await demoStorage.set(false)
      await cacheStorage.set(cacheKeys.session(origin), nextSession).catch(() => {})
      if (generation !== sessionGeneration()) {
        await secureSession.clear()
        return
      }
      setToken(loginResult.token)
      setSession(nextSession)
      setIsDemoMode(false)
      setError(null)
    },
    [origin, config],
  )

  const enterDemoMode = useCallback(async () => {
    invalidateSessionGeneration()
    setSession(null)
    setToken(null)
    setError(null)
    await secureSession.clear()
    await demoStorage.set(true)
    setIsDemoMode(true)
  }, [])

  const exitDemoMode = useCallback(async () => {
    await demoStorage.set(false)
    setIsDemoMode(false)
  }, [])

  const refresh = useCallback(async () => {
    if (!origin || !token) return
    const generation = sessionGeneration()
    try {
      const client = createApiClient(origin, async () => token)
      const nextSession = await client.me()
      await cacheStorage.set(cacheKeys.session(origin), nextSession).catch(() => {})
      if (generation === sessionGeneration()) {
        setSession(nextSession)
        setError(null)
      }
    } catch (cause) {
      if (cause instanceof MobileError && cause.status === 401) {
        setError('Your session expired. Sign in again.')
        await signOut()
      }
    }
  }, [origin, token, signOut])

  const value = useMemo(
    () => ({
      session,
      token,
      isDemoMode,
      isLoading,
      error,
      signIn,
      signOut,
      enterDemoMode,
      exitDemoMode,
      refresh,
    }),
    [
      session,
      token,
      isDemoMode,
      isLoading,
      error,
      signIn,
      signOut,
      enterDemoMode,
      exitDemoMode,
      refresh,
    ],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useSession() {
  const value = useContext(AuthContext)
  if (!value) throw new Error('useSession must be inside AuthProvider')
  return value
}
