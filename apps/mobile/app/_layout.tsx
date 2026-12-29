import React from 'react'
import { GestureHandlerRootView } from 'react-native-gesture-handler'
import { Stack } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import { ServerProvider } from '@/config/ServerProvider'
import { AuthProvider } from '@/auth/AuthProvider'
import { ThemeProvider, useTheme } from '@/theme/ThemeProvider'
import { MotionProvider, useMotion } from '@/theme/MotionProvider'
import { TripProvider } from '@/lib/TripContext'
import { BillingProvider } from '@/lib/BillingProvider'
import { CarPlaySync } from '@/lib/CarPlaySync'
import '@/lib/progressLocationTask'

function RootShell() {
  const { mode, colors } = useTheme()
  const { animationsDisabled } = useMotion()
  return (
    <>
      <StatusBar style={mode === 'dark' ? 'light' : 'dark'} />
      <Stack
        screenOptions={{
          headerShown: false,
          animation: animationsDisabled ? 'none' : 'default',
          contentStyle: { backgroundColor: colors.paper },
        }}
      >
        <Stack.Screen name="index" />
        <Stack.Screen name="(auth)" />
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="paywall" options={{ presentation: 'modal' }} />
      </Stack>
    </>
  )
}

export default function RootLayout() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <ServerProvider>
        <ThemeProvider>
          <MotionProvider>
            <AuthProvider>
              <TripProvider>
                <BillingProvider>
                  <CarPlaySync />
                  <RootShell />
                </BillingProvider>
              </TripProvider>
            </AuthProvider>
          </MotionProvider>
        </ThemeProvider>
      </ServerProvider>
    </GestureHandlerRootView>
  )
}
