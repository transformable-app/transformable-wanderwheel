import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { AccessibilityInfo } from 'react-native'
import AsyncStorage from '@react-native-async-storage/async-storage'

const STORAGE_KEY = 'wanderwheel-animations-disabled'

type MotionContextValue = {
  /** The in-app choice. When true, screen, modal, scroll and map transitions are instant. */
  animationsDisabled: boolean
  /** The device's Reduce Motion accessibility setting. */
  systemReduceMotion: boolean
  /** True when decorative animations should hold still. */
  reduceMotion: boolean
  /** False until the saved choice and the device setting have loaded. */
  motionReady: boolean
  setAnimationsDisabled: (disabled: boolean) => void
}

const MotionContext = createContext<MotionContextValue>({
  animationsDisabled: false,
  systemReduceMotion: false,
  reduceMotion: false,
  motionReady: true,
  setAnimationsDisabled: () => {},
})

export function MotionProvider({ children }: { children: React.ReactNode }) {
  const [animationsDisabled, setDisabledState] = useState(false)
  const [systemReduceMotion, setSystemReduceMotion] = useState(false)
  const [motionReady, setMotionReady] = useState(false)
  const changedByUser = useRef(false)

  useEffect(() => {
    let active = true
    let systemChanged = false

    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', (reduce) => {
      systemChanged = true
      setSystemReduceMotion(reduce)
    })

    Promise.all([
      AsyncStorage.getItem(STORAGE_KEY).catch(() => null),
      AccessibilityInfo.isReduceMotionEnabled().catch(() => false),
    ]).then(([saved, reduce]) => {
      if (!active) return
      if (!changedByUser.current) setDisabledState(saved === 'true')
      if (!systemChanged) setSystemReduceMotion(Boolean(reduce))
      setMotionReady(true)
    })

    return () => {
      active = false
      // react-native-web returns no subscription when matchMedia is unavailable.
      subscription?.remove()
    }
  }, [])

  const setAnimationsDisabled = useCallback((disabled: boolean) => {
    changedByUser.current = true
    setDisabledState(disabled)
    AsyncStorage.setItem(STORAGE_KEY, String(disabled)).catch(() => {})
  }, [])

  const value = useMemo(
    () => ({
      animationsDisabled,
      systemReduceMotion,
      reduceMotion: animationsDisabled || systemReduceMotion,
      motionReady,
      setAnimationsDisabled,
    }),
    [animationsDisabled, systemReduceMotion, motionReady, setAnimationsDisabled],
  )

  return <MotionContext.Provider value={value}>{children}</MotionContext.Provider>
}

export function useMotion() {
  return useContext(MotionContext)
}
