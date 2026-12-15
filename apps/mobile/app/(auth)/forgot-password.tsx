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
import { ArrowLeft, Mail } from 'lucide-react-native'
import { createApiClient } from '@/lib/api'
import { useServer } from '@/config/ServerProvider'
import { useTheme } from '@/theme/ThemeProvider'
import { fonts } from '@/theme/tokens'

export default function ForgotPasswordScreen() {
  const { colors } = useTheme()
  const { origin } = useServer()
  const [email, setEmail] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)

  async function submit() {
    if (busy || !origin || !email.includes('@')) return
    setBusy(true)
    setMessage(null)
    try {
      const client = createApiClient(origin, async () => '')
      await client.forgotPassword(email.trim())
      setMessage(
        'If an account exists for that email, the server will send password recovery instructions.',
      )
    } catch {
      setMessage('Recovery could not be requested. Check your server connection and try again.')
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
          <TouchableOpacity
            accessibilityRole="button"
            onPress={() => router.back()}
            style={[styles.backBtn, { borderColor: colors.rule, backgroundColor: colors.surface }]}
          >
            <ArrowLeft size={16} color={colors.ink} />
            <Text style={[styles.backText, { color: colors.ink, fontFamily: fonts.body }]}>
              Back
            </Text>
          </TouchableOpacity>

          <Text style={[styles.kicker, { color: colors.rust, fontFamily: fonts.body }]}>
            ACCOUNT RECOVERY
          </Text>
          <Text style={[styles.title, { color: colors.ink, fontFamily: fonts.display }]}>
            Recover your account.
          </Text>
          <Text style={[styles.subtitle, { color: colors.dim, fontFamily: fonts.body }]}>
            Enter the email address for your Wanderwheel account.
          </Text>

          <TextInput
            accessibilityLabel="Recovery email"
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

          <TouchableOpacity
            accessibilityRole="button"
            disabled={busy || !email.includes('@') || !origin}
            onPress={() => void submit()}
            style={[
              styles.primaryBtn,
              {
                backgroundColor:
                  busy || !email.includes('@') || !origin ? colors.rule : colors.rust,
              },
            ]}
          >
            <Mail size={16} color="#ffffff" />
            <Text style={[styles.primaryBtnText, { fontFamily: fonts.body }]}>
              {busy ? 'Sending…' : 'Send recovery instructions'}
            </Text>
          </TouchableOpacity>

          {message && (
            <View
              style={[
                styles.noticeCard,
                { backgroundColor: colors.surface, borderColor: colors.rule },
              ]}
            >
              <Text style={[styles.noticeText, { color: colors.ink, fontFamily: fonts.body }]}>
                {message}
              </Text>
            </View>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  flex: { flex: 1 },
  scroll: { padding: 24, paddingTop: 24, gap: 16 },
  backBtn: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  backText: { fontSize: 13, fontWeight: '700' },
  kicker: { fontSize: 11, fontWeight: '800', letterSpacing: 1.4, marginTop: 8 },
  title: { fontSize: 32, fontWeight: '700', lineHeight: 38 },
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
  primaryBtnText: { color: '#ffffff', fontSize: 15, fontWeight: '700' },
  noticeCard: {
    borderWidth: 1,
    borderRadius: 14,
    padding: 14,
  },
  noticeText: { fontSize: 14, lineHeight: 20 },
})
