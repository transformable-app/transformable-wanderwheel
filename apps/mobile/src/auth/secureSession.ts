import { Platform } from 'react-native'
import * as SecureStore from 'expo-secure-store'
import AsyncStorage from '@react-native-async-storage/async-storage'

const TOKEN_KEY = 'wanderwheel_jwt'

export const secureSession = {
  get: async (): Promise<string | null> => {
    if (Platform.OS === 'web') {
      return AsyncStorage.getItem(TOKEN_KEY)
    }
    return SecureStore.getItemAsync(TOKEN_KEY)
  },
  set: async (token: string): Promise<void> => {
    if (Platform.OS === 'web') {
      await AsyncStorage.setItem(TOKEN_KEY, token)
      return
    }
    await SecureStore.setItemAsync(TOKEN_KEY, token)
  },
  clear: async (): Promise<void> => {
    if (Platform.OS === 'web') {
      await AsyncStorage.removeItem(TOKEN_KEY)
      return
    }
    await SecureStore.deleteItemAsync(TOKEN_KEY)
  },
}
