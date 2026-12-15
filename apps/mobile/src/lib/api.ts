import * as SecureStore from 'expo-secure-store'
import Constants from 'expo-constants'
import { wanderwheel } from '@web/lib/wanderwheel/client'

const TOKEN_KEY = 'wanderwheel_jwt'

export const API_ORIGIN =
  process.env.EXPO_PUBLIC_API_URL ||
  (Constants.expoConfig?.extra?.apiUrl as string | undefined) ||
  'http://localhost:3000'

export async function getAuthToken(): Promise<string> {
  return (await SecureStore.getItemAsync(TOKEN_KEY)) ?? ''
}

export async function setAuthToken(token: string | null): Promise<void> {
  if (token) {
    await SecureStore.setItemAsync(TOKEN_KEY, token)
  } else {
    await SecureStore.deleteItemAsync(TOKEN_KEY)
  }
}

export const api = wanderwheel(API_ORIGIN, getAuthToken)
