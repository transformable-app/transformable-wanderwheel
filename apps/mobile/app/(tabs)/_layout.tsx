import React from 'react'
import { ActivityIndicator, View } from 'react-native'
import { Redirect, Tabs } from 'expo-router'
import { BookOpen, CalendarDays, Compass, Sun, UserRound } from 'lucide-react-native'
import { useSession } from '@/auth/AuthProvider'
import { useServer } from '@/config/ServerProvider'
import { useTheme } from '@/theme/ThemeProvider'
import { fonts } from '@/theme/tokens'
import { PlanChatFab } from '@/components/PlanChatFab'

export default function TabsLayout() {
  const { colors } = useTheme()
  const { session, isDemoMode, isLoading } = useSession()
  const server = useServer()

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
        <ActivityIndicator color={colors.rust} />
      </View>
    )
  }

  if (!session && !isDemoMode) {
    if (!server.origin) {
      return <Redirect href="/(auth)/server-setup" />
    }
    return <Redirect href="/(auth)/sign-in" />
  }

  return (
    <View style={{ flex: 1 }}>
      <Tabs
        screenOptions={{
          headerShown: false,
          tabBarActiveTintColor: colors.rust,
          tabBarInactiveTintColor: colors.dim,
          tabBarStyle: {
            backgroundColor: colors.surface,
            borderTopColor: colors.rule,
          },
          tabBarLabelStyle: {
            fontFamily: fonts.body,
            fontSize: 11,
            fontWeight: '700',
          },
        }}
      >
        <Tabs.Screen
          name="index"
          options={{
            title: 'Today',
            tabBarIcon: ({ color, size }) => <Sun size={size} color={color} />,
          }}
        />
        <Tabs.Screen
          name="itinerary"
          options={{
            title: 'Itinerary',
            tabBarIcon: ({ color, size }) => <CalendarDays size={size} color={color} />,
          }}
        />
        <Tabs.Screen
          name="explore"
          options={{
            title: 'Explore',
            tabBarIcon: ({ color, size }) => <Compass size={size} color={color} />,
          }}
        />
        <Tabs.Screen
          name="logbook"
          options={{
            title: 'Logbook',
            tabBarIcon: ({ color, size }) => <BookOpen size={size} color={color} />,
          }}
        />
        <Tabs.Screen
          name="profile"
          options={{
            title: 'Profile',
            tabBarIcon: ({ color, size }) => <UserRound size={size} color={color} />,
          }}
        />
      </Tabs>
      <PlanChatFab />
    </View>
  )
}
