import React, { useState } from 'react'
import {
  Alert,
  Linking,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native'
import Constants from 'expo-constants'
import { router } from 'expo-router'
import { Check, LogIn, LogOut, Plus, RefreshCw, Server, Settings2, Share2, Trash2 } from 'lucide-react-native'
import { useSession } from '@/auth/AuthProvider'
import { useServer } from '@/config/ServerProvider'
import { useTrip } from '@/lib/TripContext'
import { TripManagementModals, type TripManagementModalKind } from '@/components/TripManagementModals'
import { useTheme, type ThemePreference } from '@/theme/ThemeProvider'
import { fonts } from '@/theme/tokens'

const THEME_OPTIONS: ThemePreference[] = ['system', 'light', 'dark']

export default function ProfileScreen() {
  const { colors, preference, setPreference } = useTheme()
  const { session, isDemoMode, signOut, exitDemoMode } = useSession()
  const { origin, config } = useServer()
  const {
    tripId,
    trips,
    title,
    myRole,
    isDemo,
    isOffline,
    isFromCache,
    lastSyncedAt,
    pendingSyncCount,
    refresh,
    selectTrip,
    acceptInvite,
    clearCache,
  } = useTrip()
  const [link, setLink] = useState('')
  const [busy, setBusy] = useState(false)
  const [feedback, setFeedback] = useState<string | null>(null)
  const [tripModal, setTripModal] = useState<TripManagementModalKind | null>(null)

  async function handleOpenWebsite() {
    try {
      await Linking.openURL('https://wanderwheel.formable.app')
    } catch {
      Alert.alert('Could not open website', 'Please try again or visit https://wanderwheel.formable.app in your browser.')
    }
  }

  const enabledCapabilities = Object.entries(session?.capabilities ?? config?.capabilities ?? {})
    .filter(([, enabled]) => enabled)
    .map(([name]) => name)

  async function handleRefresh() {
    if (busy) return
    setBusy(true)
    setFeedback(null)
    try {
      await refresh()
      setFeedback('Trip data refreshed.')
    } catch (cause) {
      setFeedback(cause instanceof Error ? cause.message : 'Could not refresh trip data.')
    } finally {
      setBusy(false)
    }
  }

  async function handleClearCache() {
    if (busy) return
    setBusy(true)
    setFeedback(null)
    try {
      await clearCache()
      setFeedback('Offline cache cleared.')
    } catch (cause) {
      setFeedback(cause instanceof Error ? cause.message : 'Could not clear offline cache.')
    } finally {
      setBusy(false)
    }
  }

  async function handleSignInFromDemo() {
    if (busy) return
    setBusy(true)
    try {
      await exitDemoMode()
      router.replace('/(auth)/sign-in')
    } finally {
      setBusy(false)
    }
  }

  async function handleSignOut() {
    if (busy) return
    setBusy(true)
    setFeedback(null)
    try {
      await signOut()
      router.replace('/(auth)/sign-in')
    } catch (cause) {
      setFeedback(cause instanceof Error ? cause.message : 'Could not sign out.')
    } finally {
      setBusy(false)
    }
  }

  const version = Constants.expoConfig?.version ?? '0.1.0'

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.paper }]}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <Text style={[styles.kicker, { color: colors.rust, fontFamily: fonts.body }]}>
          PROFILE
        </Text>
        <Text style={[styles.title, { color: colors.ink, fontFamily: fonts.display }]}>
          {session ? 'Your Wanderwheel' : 'Demo mode.'}
        </Text>

        {session && !isDemoMode && (
          <View style={[styles.card, { borderColor: colors.rule }]}>
            <TextInput
              placeholder="Paste a trip invite link"
              placeholderTextColor={colors.dim}
              style={{ color: colors.ink, padding: 12 }}
              value={link}
              onChangeText={setLink}
              autoCapitalize="none"
              autoCorrect={false}
            />
            <TouchableOpacity
              style={[styles.tripActionBtn, { borderColor: colors.rule }]}
              disabled={busy || !link.trim()}
              onPress={async () => {
                setBusy(true)
                try {
                  await acceptInvite(link)
                  setLink('')
                  setFeedback('Trip joined.')
                } catch {
                  setFeedback('Check the invite, your account email and the selected server.')
                } finally {
                  setBusy(false)
                }
              }}
            >
              <Text style={{ color: colors.rust }}>Accept invite link</Text>
            </TouchableOpacity>
          </View>
        )}
        {!isDemo && (
          <>
            <Text style={[styles.sectionLabel, { color: colors.rust, fontFamily: fonts.body }]}>
              MY TRIPS
            </Text>
            <View
              style={[
                styles.card,
                { backgroundColor: colors.surface, borderColor: colors.rule },
              ]}
            >
              {trips.map((t) => {
                const active = t.id === tripId
                return (
                  <TouchableOpacity
                    key={t.id}
                    accessibilityRole="button"
                    disabled={busy}
                    onPress={() => void selectTrip(t.id)}
                    style={[
                      styles.tripRow,
                      {
                        borderColor: active ? colors.rust : colors.rule,
                        backgroundColor: active ? colors.paper : 'transparent',
                      },
                    ]}
                  >
                    <View style={styles.tripRowText}>
                      <Text
                        style={[
                          styles.tripTitle,
                          { color: colors.ink, fontFamily: fonts.body },
                        ]}
                      >
                        {t.title}
                      </Text>
                      <Text
                        style={[
                          styles.tripMeta,
                          { color: colors.dim, fontFamily: fonts.body },
                        ]}
                      >
                        {t.status} · {t.myRole}
                      </Text>
                    </View>
                    {active && <Check size={16} color={colors.rust} />}
                  </TouchableOpacity>
                )
              })}

              <View style={styles.tripActions}>
                <TouchableOpacity
                  accessibilityRole="button"
                  onPress={() => setTripModal('new-trip')}
                  style={[styles.primaryBtn, { backgroundColor: colors.rust }]}
                >
                  <Plus size={16} color="#ffffff" />
                  <Text style={[styles.primaryBtnText, { fontFamily: fonts.body }]}>
                    New trip
                  </Text>
                </TouchableOpacity>

                {(myRole === 'owner' || myRole === 'editor') && tripId && (
                  <>
                    <TouchableOpacity
                      accessibilityRole="button"
                      onPress={() => setTripModal('trip-progress')}
                      style={[styles.tripActionBtn, { borderColor: colors.rule }]}
                    >
                      <Settings2 size={15} color={colors.ink} />
                      <Text
                        style={[
                          styles.tripActionText,
                          { color: colors.ink, fontFamily: fonts.body },
                        ]}
                      >
                        Update trip progress
                      </Text>
                    </TouchableOpacity>
                  </>
                )}
                {myRole === 'owner' && tripId && (
                  <>
                    <TouchableOpacity
                      accessibilityRole="button"
                      onPress={() => setTripModal('trip-access')}
                      style={[styles.tripActionBtn, { borderColor: colors.rule }]}
                    >
                      <Share2 size={15} color={colors.ink} />
                      <Text
                        style={[
                          styles.tripActionText,
                          { color: colors.ink, fontFamily: fonts.body },
                        ]}
                      >
                        Trip access & invites
                      </Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      accessibilityRole="button"
                      onPress={() => setTripModal('delete-trip')}
                      style={[styles.tripActionBtn, { borderColor: colors.rust }]}
                    >
                      <Trash2 size={15} color={colors.rust} />
                      <Text
                        style={[
                          styles.tripActionText,
                          { color: colors.rust, fontFamily: fonts.body },
                        ]}
                      >
                        Delete trip
                      </Text>
                    </TouchableOpacity>
                  </>
                )}
              </View>
            </View>
          </>
        )}

        <Text style={[styles.sectionLabel, { color: colors.rust, fontFamily: fonts.body }]}>
          PLAN
        </Text>
        <View
          style={[
            styles.card,
            { backgroundColor: colors.surface, borderColor: colors.rule },
          ]}
        >
          <Text style={[styles.bodyText, { color: colors.ink, fontFamily: fonts.body }]}>
            {session?.entitlements?.tier === 'lifetime'
              ? 'Wanderwheel Lifetime'
              : session?.isPro
                ? 'Wanderwheel Pro'
                : session
                  ? 'Free · 1 owned trip included'
                  : 'Demo mode'}
          </Text>
          <TouchableOpacity
            accessibilityRole="button"
            onPress={() => router.push('/paywall')}
            style={[styles.secondaryBtn, { backgroundColor: colors.paper, borderColor: colors.rule }]}
          >
            <Text style={[styles.secondaryBtnText, { color: colors.rust, fontFamily: fonts.body }]}>
              {session?.entitlements?.tier === 'lifetime' || session?.isPro
                ? 'Manage plan'
                : session
                  ? 'Upgrade to Pro'
                  : 'View plans'}
            </Text>
          </TouchableOpacity>
        </View>

        <Text style={[styles.sectionLabel, { color: colors.rust, fontFamily: fonts.body }]}>
          APPEARANCE
        </Text>
        <View style={styles.themeRow}>
          {THEME_OPTIONS.map((option) => {
            const active = preference === option
            return (
              <TouchableOpacity
                key={option}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                onPress={() => setPreference(option)}
                style={[
                  styles.themeChip,
                  {
                    backgroundColor: active ? colors.rust : colors.surface,
                    borderColor: active ? colors.rust : colors.rule,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.themeChipText,
                    { color: active ? '#ffffff' : colors.ink, fontFamily: fonts.body },
                  ]}
                >
                  {option.charAt(0).toUpperCase() + option.slice(1)}
                </Text>
              </TouchableOpacity>
            )
          })}
        </View>

        <Text style={[styles.sectionLabel, { color: colors.rust, fontFamily: fonts.body }]}>
          TRIP SYNC
        </Text>
        <View
          style={[
            styles.card,
            { backgroundColor: colors.surface, borderColor: colors.rule },
          ]}
        >
          <Text style={[styles.bodyText, { color: colors.ink, fontFamily: fonts.body }]}>
            Active trip: {title}
          </Text>
          <Text style={[styles.accountEmail, { color: colors.dim, fontFamily: fonts.body }]}>
            Status:{' '}
            {isDemo || isDemoMode
              ? 'Sample demo data'
              : isOffline
                ? 'Offline · Using cached trip data'
                : isFromCache
                  ? 'Loaded from offline cache'
                  : 'Synced with server'}
          </Text>
          {lastSyncedAt && !isDemo && !isDemoMode && (
            <Text style={[styles.accountEmail, { color: colors.dim, fontFamily: fonts.body }]}>
              Last synced: {new Date(lastSyncedAt).toLocaleString()}
            </Text>
          )}
          {pendingSyncCount > 0 && (
            <Text style={[styles.accountEmail, { color: colors.rust, fontFamily: fonts.body }]}>
              Pending offline updates: {pendingSyncCount}
            </Text>
          )}
          {session && (
            <View style={styles.actions}>
              <TouchableOpacity
                accessibilityRole="button"
                disabled={busy}
                onPress={() => void handleRefresh()}
                style={[
                  styles.secondaryBtn,
                  { backgroundColor: colors.paper, borderColor: colors.rule },
                ]}
              >
                <RefreshCw size={15} color={colors.ink} />
                <Text style={[styles.secondaryBtnText, { color: colors.ink, fontFamily: fonts.body }]}>
                  {busy ? 'Refreshing…' : 'Refresh trip data'}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                accessibilityRole="button"
                disabled={busy}
                onPress={() => void handleClearCache()}
                style={[
                  styles.secondaryBtn,
                  { backgroundColor: colors.paper, borderColor: colors.rule },
                ]}
              >
                <Text style={[styles.secondaryBtnText, { color: colors.dim, fontFamily: fonts.body }]}>
                  Clear offline cache
                </Text>
              </TouchableOpacity>
            </View>
          )}
        </View>

        <Text style={[styles.sectionLabel, { color: colors.rust, fontFamily: fonts.body }]}>
          CONNECTION
        </Text>
        {session ? (
          <View
            style={[
              styles.card,
              { backgroundColor: colors.surface, borderColor: colors.rule },
            ]}
          >
            <Text style={[styles.accountName, { color: colors.ink, fontFamily: fonts.display }]}>
              {session.name || session.email}
            </Text>
            <Text style={[styles.accountEmail, { color: colors.dim, fontFamily: fonts.body }]}>
              {session.email}
            </Text>
            {origin && (
              <Text
                selectable
                style={[styles.serverOrigin, { color: colors.dim, fontFamily: fonts.body }]}
              >
                {origin}
              </Text>
            )}

            <Text style={[styles.sectionLabel, { color: colors.rust, fontFamily: fonts.body }]}>
              ROLES
            </Text>
            <Text style={[styles.bodyText, { color: colors.ink, fontFamily: fonts.body }]}>
              {session.roleNames.length > 0 ? session.roleNames.join(' · ') : 'Member'}
            </Text>

            <Text style={[styles.sectionLabel, { color: colors.rust, fontFamily: fonts.body }]}>
              SERVER CAPABILITIES
            </Text>
            <Text style={[styles.bodyText, { color: colors.ink, fontFamily: fonts.body }]}>
              {enabledCapabilities.length > 0
                ? enabledCapabilities.join(' · ')
                : 'No capabilities reported'}
            </Text>
          </View>
        ) : (
          <View
            style={[
              styles.card,
              { backgroundColor: colors.surface, borderColor: colors.rule },
            ]}
          >
            <Text style={[styles.accountName, { color: colors.ink, fontFamily: fonts.display }]}>
              Exploring sample journal
            </Text>
            <Text style={[styles.bodyText, { color: colors.dim, fontFamily: fonts.body }]}>
              You’re viewing Wanderwheel in demo mode with the sample Coast to Coast trip. Sign in
              to sync your own trips, stops, and live rides.
            </Text>
            {origin && (
              <Text
                selectable
                style={[styles.serverOrigin, { color: colors.dim, fontFamily: fonts.body }]}
              >
                Server: {origin}
              </Text>
            )}
            <TouchableOpacity
              accessibilityRole="button"
              disabled={busy}
              onPress={() => void handleSignInFromDemo()}
              style={[styles.primaryBtn, { backgroundColor: colors.rust }]}
            >
              <LogIn size={16} color="#ffffff" />
              <Text style={[styles.primaryBtnText, { fontFamily: fonts.body }]}>
                Sign in to your account
              </Text>
            </TouchableOpacity>
          </View>
        )}

        {feedback && (
          <View
            style={[
              styles.card,
              { backgroundColor: colors.surface, borderColor: colors.rule },
            ]}
          >
            <Text style={[styles.bodyText, { color: colors.ink, fontFamily: fonts.body }]}>
              {feedback}
            </Text>
          </View>
        )}

        <Text style={[styles.sectionLabel, { color: colors.rust, fontFamily: fonts.body }]}>
          ACCOUNT & SERVER
        </Text>
        <View style={styles.actions}>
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

          {session && (
            <TouchableOpacity
              accessibilityRole="button"
              disabled={busy}
              onPress={() => void handleSignOut()}
              style={[
                styles.secondaryBtn,
                { backgroundColor: colors.surface, borderColor: colors.stopFg },
              ]}
            >
              <LogOut size={16} color={colors.stopFg} />
              <Text
                style={[styles.secondaryBtnText, { color: colors.stopFg, fontFamily: fonts.body }]}
              >
                Sign out
              </Text>
            </TouchableOpacity>
          )}
        </View>

        <Text style={[styles.sectionLabel, { color: colors.rust, fontFamily: fonts.body }]}>
          ABOUT WANDERWHEEL
        </Text>
        <Text style={[styles.aboutText, { color: colors.dim, fontFamily: fonts.body }]}>
          Wanderwheel connects to your self-hosted Payload server to sync trips, stops, routes, and
          live ride sharing.
        </Text>
        <Text style={[styles.versionText, { color: colors.dim, fontFamily: fonts.body }]}>
          Wanderwheel · {version}
        </Text>
        <TouchableOpacity
          accessibilityRole="link"
          accessibilityHint="Opens the Wanderwheel website in your browser"
          onPress={() => void handleOpenWebsite()}
          style={[
            styles.secondaryBtn,
            { backgroundColor: colors.surface, borderColor: colors.rule },
          ]}
        >
          <Text style={[styles.secondaryBtnText, { color: colors.ink, fontFamily: fonts.body }]}>
            wanderwheel.formable.app
          </Text>
        </TouchableOpacity>
      </ScrollView>
      <TripManagementModals modal={tripModal} onClose={() => setTripModal(null)} />
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { padding: 20, paddingBottom: 40, gap: 14 },
  kicker: { fontSize: 11, fontWeight: '800', letterSpacing: 1.4 },
  title: { fontSize: 32, fontWeight: '700', marginBottom: 4 },
  tripRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  tripRowText: { flex: 1, gap: 2 },
  tripTitle: { fontSize: 14, fontWeight: '700' },
  tripMeta: { fontSize: 12, textTransform: 'capitalize' },
  tripActions: { gap: 8, marginTop: 4 },
  tripActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: 10,
    paddingVertical: 10,
  },
  tripActionText: { fontSize: 13, fontWeight: '700' },
  card: {
    borderWidth: 1,
    borderRadius: 16,
    padding: 16,
    gap: 8,
  },
  accountName: { fontSize: 22, fontWeight: '700' },
  accountEmail: { fontSize: 14 },
  serverOrigin: { fontSize: 12, marginTop: 2 },
  sectionLabel: { fontSize: 11, fontWeight: '800', letterSpacing: 1.2, marginTop: 6 },
  bodyText: { fontSize: 14, lineHeight: 20 },
  themeRow: { flexDirection: 'row', gap: 10 },
  themeChip: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
  },
  themeChipText: { fontSize: 14, fontWeight: '700' },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderRadius: 12,
    paddingVertical: 13,
    marginTop: 6,
  },
  primaryBtnText: { color: '#ffffff', fontSize: 15, fontWeight: '700' },
  actions: { gap: 10 },
  secondaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: 12,
    paddingVertical: 13,
  },
  secondaryBtnText: { fontSize: 14, fontWeight: '700' },
  aboutText: { fontSize: 13, lineHeight: 19 },
  versionText: { fontSize: 12, marginTop: 4 },
})
