import Constants from 'expo-constants'
import { wanderwheel } from '@web/lib/wanderwheel/client'
import { secureSession } from '@/auth/secureSession'

export const API_ORIGIN =
  process.env.EXPO_PUBLIC_API_URL ||
  (Constants.expoConfig?.extra?.apiUrl as string | undefined) ||
  (__DEV__ ? 'http://localhost:3000' : 'https://wanderwheel.formable.app')

export async function getAuthToken(): Promise<string> {
  return (await secureSession.get()) ?? ''
}

export async function setAuthToken(token: string | null): Promise<void> {
  if (token) {
    await secureSession.set(token)
  } else {
    await secureSession.clear()
  }
}

export function createApiClient(
  origin: string,
  tokenGetter: () => Promise<string> = getAuthToken,
  onUnauthorized?: () => void,
) {
  return wanderwheel(origin, tokenGetter, onUnauthorized)
}

export const api = createApiClient(API_ORIGIN)
