import React from 'react'
import { ActivityIndicator, View } from 'react-native'
import { Redirect } from 'expo-router'
import { useSession } from '@/auth/AuthProvider'
import { useServer } from '@/config/ServerProvider'
import { useTheme } from '@/theme/ThemeProvider'

export default function Index() {
  const { session, isDemoMode, isLoading } = useSession()
  const server = useServer()
  const { colors } = useTheme()

  if (isLoading || server.isLoading) {
    return (
      <View
        style={{
          flex: 1,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: colors.paper,
        }}
      >
        <ActivityIndicator accessibilityLabel="Loading session" color={colors.rust} />
      </View>
    )
  }

  if (session || isDemoMode) {
    return <Redirect href="/(tabs)" />
  }

  if (!server.origin) {
    return <Redirect href="/(auth)/server-setup" />
  }

  return <Redirect href="/(auth)/sign-in" />
}
