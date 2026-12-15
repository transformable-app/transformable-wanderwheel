import React, { createContext, useContext, useEffect, useState } from 'react'
import { useColorScheme } from 'react-native'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { palette, type ThemeColors, type ThemeMode } from './tokens'

const STORAGE_KEY = 'wanderwheel-theme'

export type ThemePreference = 'system' | ThemeMode

type ThemeContextValue = {
  mode: ThemeMode
  preference: ThemePreference
  colors: ThemeColors
  toggle: () => void
  setMode: (mode: ThemeMode) => void
  setPreference: (preference: ThemePreference) => void
}

const ThemeContext = createContext<ThemeContextValue>({
  mode: 'light',
  preference: 'system',
  colors: palette.light,
  toggle: () => {},
  setMode: () => {},
  setPreference: () => {},
})

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const system = useColorScheme()
  const [preference, setPreferenceState] = useState<ThemePreference>('system')

  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY)
      .then((saved) => {
        if (saved === 'light' || saved === 'dark' || saved === 'system') {
          setPreferenceState(saved)
        }
      })
      .catch(() => {})
  }, [])

  const mode: ThemeMode =
    preference === 'system' ? (system === 'dark' ? 'dark' : 'light') : preference

  const setPreference = (next: ThemePreference) => {
    setPreferenceState(next)
    AsyncStorage.setItem(STORAGE_KEY, next).catch(() => {})
  }

  const setMode = (next: ThemeMode) => setPreference(next)

  const toggle = () => setPreference(mode === 'dark' ? 'light' : 'dark')

  return (
    <ThemeContext.Provider
      value={{ mode, preference, colors: palette[mode], toggle, setMode, setPreference }}
    >
      {children}
    </ThemeContext.Provider>
  )
}

export function useTheme() {
  return useContext(ThemeContext)
}
