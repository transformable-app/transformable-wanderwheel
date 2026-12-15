import React, { useState } from 'react'
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native'
import { router } from 'expo-router'
import { ArrowRight, Compass, X } from 'lucide-react-native'
import { useServer } from '@/config/ServerProvider'
import { useSession } from '@/auth/AuthProvider'
import { normalizeServerOrigin } from '@/config/server'
import { useTheme } from '@/theme/ThemeProvider'
import { fonts } from '@/theme/tokens'
import { WanderwheelMark } from '@/components/WanderwheelMark'

export default function ServerSetupScreen() {
  const { colors } = useTheme()
  const { origin, selectServer } = useServer()
  const { enterDemoMode } = useSession()
  const [value, setValue] = useState(origin ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function connect(confirmed = false) {
    if (busy) return
    let next: string
    try {
      next = normalizeServerOrigin(value)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Enter a valid server URL.')
      return
    }

    if (origin && origin !== next && !confirmed) {
      Alert.alert(
        'Change server?',
        'Your current session will be cleared before connecting to the new server.',
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Change server', style: 'destructive', onPress: () => void connect(true) },
        ],
      )
      return
    }

    setBusy(true)
    setError(null)
    try {
      await selectServer(next)
      router.replace('/(auth)/sign-in')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Connection failed.')
    } finally {
      setBusy(false)
    }
  }

  async function continueInDemo() {
    if (busy) return
    setBusy(true)
    try {
      await enterDemoMode()
      router.replace('/(tabs)')
    } finally {
      setBusy(false)
    }
  }

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.paper }]}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.flex}
      >
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          <View style={styles.brandRow}>
            <WanderwheelMark size={40} />
            <Text style={[styles.brandName, { color: colors.ink, fontFamily: fonts.display }]}>
              Wanderwheel
            </Text>
          </View>

          <Text style={[styles.kicker, { color: colors.rust, fontFamily: fonts.body }]}>
            SERVER CONNECTION
          </Text>
          <Text style={[styles.title, { color: colors.ink, fontFamily: fonts.display }]}>
            Connect your server.
          </Text>
          <Text style={[styles.subtitle, { color: colors.dim, fontFamily: fonts.body }]}>
            Enter the URL of your Wanderwheel deployment. We’ll verify its mobile API before
            signing in.
          </Text>

          <TextInput
            accessibilityLabel="Server URL"
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            placeholder="https://wanderwheel.formable.app"
            placeholderTextColor={colors.dim}
            value={value}
            onChangeText={setValue}
            style={[
              styles.input,
              {
                color: colors.ink,
                backgroundColor: colors.field,
                borderColor: colors.rule,
                fontFamily: fonts.body,
              },
            ]}
          />

          <TouchableOpacity
            accessibilityRole="button"
            disabled={busy}
            onPress={() => void connect()}
            style={[styles.primaryBtn, { backgroundColor: busy ? colors.rule : colors.rust }]}
          >
            <Text style={[styles.primaryBtnText, { fontFamily: fonts.body }]}>
              {busy ? 'Checking compatibility…' : 'Connect'}
            </Text>
            <ArrowRight size={16} color="#ffffff" />
          </TouchableOpacity>

          {error && (
            <View
              style={[
                styles.errorCard,
                { backgroundColor: colors.stopBg, borderColor: colors.stopFg },
              ]}
            >
              <Text style={[styles.errorTitle, { color: colors.stopFg, fontFamily: fonts.body }]}>
                Could not connect
              </Text>
              <Text style={[styles.errorBody, { color: colors.ink, fontFamily: fonts.body }]}>
                {error}
              </Text>
            </View>
          )}

          <TouchableOpacity
            accessibilityRole="button"
            disabled={busy}
            onPress={() => void continueInDemo()}
            style={[
              styles.secondaryBtn,
              { backgroundColor: colors.surface, borderColor: colors.rust },
            ]}
          >
            <Compass size={16} color={colors.rust} />
            <Text style={[styles.secondaryBtnText, { color: colors.rust, fontFamily: fonts.body }]}>
              Continue in demo mode
            </Text>
          </TouchableOpacity>

          {origin && (
            <TouchableOpacity
              accessibilityRole="button"
              onPress={() => router.back()}
              style={[
                styles.secondaryBtn,
                { backgroundColor: colors.surface, borderColor: colors.rule },
              ]}
            >
              <X size={16} color={colors.ink} />
              <Text style={[styles.secondaryBtnText, { color: colors.ink, fontFamily: fonts.body }]}>
                Cancel
              </Text>
            </TouchableOpacity>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  flex: { flex: 1 },
  scroll: { padding: 24, paddingTop: 32, gap: 16 },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 8 },
  brandName: { fontSize: 22, fontWeight: '700' },
  kicker: { fontSize: 11, fontWeight: '800', letterSpacing: 1.4 },
  title: { fontSize: 34, fontWeight: '700', lineHeight: 40 },
  subtitle: { fontSize: 15, lineHeight: 22 },
  input: {
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 16,
    paddingVertical: 14,
    fontSize: 16,
  },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderRadius: 14,
    paddingVertical: 15,
  },
  primaryBtnText: { color: '#ffffff', fontSize: 16, fontWeight: '700' },
  errorCard: {
    borderWidth: 1,
    borderRadius: 14,
    padding: 14,
    gap: 4,
  },
  errorTitle: { fontSize: 13, fontWeight: '800' },
  errorBody: { fontSize: 13, lineHeight: 19 },
  secondaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: 14,
    paddingVertical: 14,
  },
  secondaryBtnText: { fontSize: 15, fontWeight: '700' },
})
