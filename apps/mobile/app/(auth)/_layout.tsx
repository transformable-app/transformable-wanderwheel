import React from 'react'
import { Stack } from 'expo-router'
import { useTheme } from '@/theme/ThemeProvider'
import { useMotion } from '@/theme/MotionProvider'

export default function AuthLayout() {
  const { colors } = useTheme()
  const { animationsDisabled } = useMotion()
  return (
    <Stack
      screenOptions={{
        headerShown: false,
        animation: animationsDisabled ? 'none' : 'default',
        contentStyle: { backgroundColor: colors.paper },
      }}
    />
  )
}
