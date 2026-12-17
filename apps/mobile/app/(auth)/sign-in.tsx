import React, { useState } from 'react'
import {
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
import { ArrowRight, Compass, KeyRound, Server } from 'lucide-react-native'
import { createApiClient } from '@/lib/api'
import { MobileError } from '@web/lib/wanderwheel/client'
import { useSession } from '@/auth/AuthProvider'
import { useServer } from '@/config/ServerProvider'
import { useTheme } from '@/theme/ThemeProvider'
import { fonts } from '@/theme/tokens'
import { WanderwheelMark } from '@/components/WanderwheelMark'

export default function SignInScreen() {
  const { colors } = useTheme()
  const auth = useSession()
  const server = useServer()
  const [signup, setSignup] = useState(false)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(auth.error)

  async function submit() {
    if (busy || !email.trim() || !password) return
    setBusy(true)
    setError(null)
    try {
      if (signup && server.origin) {
        if (password.length < 12 || password.length > 128)
          throw Error('Use a password of 12 to 128 characters.')
        try {
          await createApiClient(server.origin).registerFree(email.trim(), password)
        } catch (e) {
          if (e instanceof MobileError && e.status === 409)
            throw Error('This email already has an account. Sign in instead.')
          throw Error('Could not create an account. Check your email address and try again.')
        }
        setSignup(false)
      }
      await auth.signIn(email.trim(), password)
      router.replace('/(tabs)')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Sign-in failed. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  async function continueInDemo() {
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      await auth.enterDemoMode()
      router.replace('/(tabs)')
    } finally {
      setBusy(false)
    }
  }

  const serverUnavailable = !server.config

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
            {signup ? 'CREATE A FREE ACCOUNT' : 'WELCOME BACK'}
          </Text>
          <Text style={[styles.title, { color: colors.ink, fontFamily: fonts.display }]}>
            Your trip journal, with you.
          </Text>
          <Text style={[styles.subtitle, { color: colors.dim, fontFamily: fonts.body }]}>
            {signup
              ? 'Use the address that received your invitation and a password of at least 12 characters.'
              : 'Sign in to sync trips, stops and rides, or explore in demo mode offline.'}
          </Text>

          {server.origin && (
            <View
              style={[
                styles.serverPill,
                { backgroundColor: colors.surface, borderColor: colors.rule },
              ]}
            >
              <Text
                numberOfLines={1}
                style={[styles.serverText, { color: colors.dim, fontFamily: fonts.body }]}
              >
                Server: {server.origin}
                {serverUnavailable ? ' (offline or unverified)' : ''}
              </Text>
            </View>
          )}

          <View style={styles.form}>
            <TextInput
              accessibilityLabel="Email"
              autoCapitalize="none"
              autoCorrect={false}
              spellCheck={false}
              keyboardType="email-address"
              placeholder="Email"
              placeholderTextColor={colors.dim}
              value={email}
              onChangeText={setEmail}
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
            <TextInput
              accessibilityLabel="Password"
              autoCapitalize="none"
              autoCorrect={false}
              secureTextEntry
              placeholder="Password"
              placeholderTextColor={colors.dim}
              value={password}
              onChangeText={setPassword}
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
              disabled={busy || !email.trim() || !password || serverUnavailable}
              onPress={() => void submit()}
              style={[
                styles.primaryBtn,
                {
                  backgroundColor:
                    busy || !email.trim() || !password || serverUnavailable
                      ? colors.rule
                      : colors.rust,
                },
              ]}
            >
              <Text style={[styles.primaryBtnText, { fontFamily: fonts.body }]}>
                {busy ? 'Please wait…' : signup ? 'Create free account' : 'Sign in'}
              </Text>
              <ArrowRight size={16} color="#ffffff" />
            </TouchableOpacity>
            <TouchableOpacity
              accessibilityRole="button"
              disabled={busy}
              onPress={() => {
                setSignup(!signup)
                setError(null)
              }}
            >
              <Text style={{ color: colors.rust, textAlign: 'center', padding: 10 }}>
                {signup ? 'Already have an account? Sign in' : 'Create a free account'}
              </Text>
            </TouchableOpacity>
          </View>

          {(error || server.error) && (
            <View
              style={[
                styles.errorCard,
                { backgroundColor: colors.stopBg, borderColor: colors.stopFg },
              ]}
            >
              <Text style={[styles.errorTitle, { color: colors.stopFg, fontFamily: fonts.body }]}>
                Sign-in unavailable
              </Text>
              <Text style={[styles.errorBody, { color: colors.ink, fontFamily: fonts.body }]}>
                {error ?? server.error}
              </Text>
            </View>
          )}

          <View style={styles.actions}>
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

            <TouchableOpacity
              accessibilityRole="button"
              onPress={() => router.push('/(auth)/forgot-password')}
              style={[
                styles.secondaryBtn,
                { backgroundColor: colors.surface, borderColor: colors.rule },
              ]}
            >
              <KeyRound size={16} color={colors.ink} />
              <Text style={[styles.secondaryBtnText, { color: colors.ink, fontFamily: fonts.body }]}>
                Forgot password
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              accessibilityRole="button"
              onPress={() => router.push('/(auth)/server-setup')}
              style={[
                styles.secondaryBtn,
                { backgroundColor: colors.surface, borderColor: colors.rule },
              ]}
            >
              <Server size={16} color={colors.ink} />
              <Text style={[styles.secondaryBtnText, { color: colors.ink, fontFamily: fonts.body }]}>
                Change server
              </Text>
            </TouchableOpacity>
          </View>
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
  serverPill: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  serverText: { fontSize: 12 },
  form: { gap: 12, marginTop: 4 },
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
    marginTop: 4,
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
  actions: { gap: 10, marginTop: 8 },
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
