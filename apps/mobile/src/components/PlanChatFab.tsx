import React, { useEffect, useRef, useState } from 'react'
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { router, useSegments } from 'expo-router'
import { History, MessageCircle, RotateCcw, Send, X } from 'lucide-react-native'
import { MobileError } from '@web/lib/wanderwheel/client'
import type { PlanVersion } from '@web/lib/wanderwheel/planChat'
import { useSession } from '@/auth/AuthProvider'
import { useServer } from '@/config/ServerProvider'
import { createApiClient } from '@/lib/api'
import { useTrip } from '@/lib/TripContext'
import { useTheme } from '@/theme/ThemeProvider'
import { useMotion } from '@/theme/MotionProvider'
import { fonts } from '@/theme/tokens'

export function PlanChatFab() {
  const insets = useSafeAreaInsets()
  const segments = useSegments()
  const { colors } = useTheme()
  const { animationsDisabled } = useMotion()
  const { session, token, isDemoMode } = useSession()
  const { origin } = useServer()
  const { tripId, revision, myRole, routeDetails, refresh } = useTrip()

  const [open, setOpen] = useState(false)
  const [tab, setTab] = useState<'chat' | 'versions'>('chat')
  const [versions, setVersions] = useState<PlanVersion[]>([])
  const [currentRevision, setCurrentRevision] = useState(revision)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [needsUpgrade, setNeedsUpgrade] = useState(false)
  const [busy, setBusy] = useState(false)
  const [loading, setLoading] = useState(false)
  const [confirmation, setConfirmation] = useState<string | undefined>(undefined)
  const [answers, setAnswers] = useState<{ message: string; reply: string }[]>([])
  const scrollRef = useRef<ScrollView>(null)

  const canEdit = myRole === 'owner' || myRole === 'editor'
  const isProfileTab = segments[segments.length - 1] === 'profile'
  const visible = Boolean(session && !isDemoMode && tripId && origin && token && !isProfileTab)

  useEffect(() => {
    setCurrentRevision(revision)
  }, [revision])

  useEffect(() => {
    setVersions([])
    setAnswers([])
    setConfirmation(undefined)
    setError('')
    setMessage('')
  }, [tripId])

  useEffect(() => {
    if (!open || !visible || !tripId || !origin || !token || busy) return
    let active = true
    setLoading(true)
    const client = createApiClient(origin, async () => token)
    client
      .trip(tripId)
      .planVersions()
      .then((result) => {
        if (!active) return
        setVersions(result.versions)
        setCurrentRevision(result.revision)
      })
      .catch(() => {
        if (active) {
          setError('Could not load version history. Reopen the chat to retry.')
        }
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [open, visible, tripId, origin, token, revision, busy])

  useEffect(() => {
    if (!open || tab !== 'chat') return
    const timer = setTimeout(() => {
      scrollRef.current?.scrollToEnd({ animated: !animationsDisabled })
    }, 60)
    return () => clearTimeout(timer)
  }, [open, tab, versions.length, answers.length, busy, animationsDisabled])

  if (!visible) return null

  async function handleChange(versionId?: string) {
    if (busy || !tripId || !origin || !token) return
    const sent = message.trim()
    if (!versionId && !sent) return

    setBusy(true)
    setError('')
    setNeedsUpgrade(false)
    try {
      const client = createApiClient(origin, async () => token).trip(tripId)
      const result = versionId
        ? await client.rollback(versionId, currentRevision)
        : await client.chat(sent, currentRevision)
      setVersions(result.versions)
      setCurrentRevision(result.revision)
      setConfirmation(undefined)
      if (!versionId) {
        setMessage('')
        setAnswers((prev) => [...prev, { message: sent, reply: result.reply }])
      }
      if (result.revision !== currentRevision) {
        try {
          await refresh()
        } catch {
          setError('Plan saved. Refresh the trip to see the updated itinerary.')
        }
      }
    } catch (err) {
      const code = err instanceof MobileError ? err.code : ''
      const limit = code === 'FREE_PROMPT_LIMIT_REACHED'
      setNeedsUpgrade(limit)
      setError(
        code === 'REVISION_CONFLICT' || code === 'PLAN_ENTRIES_CHANGED'
          ? 'The plan changed elsewhere. Reopen the chat to refresh, then try again.'
          : code === 'AI_UNAVAILABLE'
            ? 'Gemini is unavailable. Your plan has not changed; you can still restore a saved version.'
            : code === 'PLAN_VERSION_LIMIT'
              ? 'This trip has reached its saved-version limit. Your plan has not changed.'
              : limit
                ? 'You’ve used all five free AI prompts. Upgrade to Wanderwheel Pro for unlimited AI planning.'
                : code === 'LOGGED_ACTIVITY_PROTECTED' || code === 'UNSAFE_PLAN_CHANGE'
                  ? 'That change conflicts with saved activities or dates. Try a more specific request.'
                  : 'Could not save the change. Reopen version history to check the current plan before retrying.',
      )
    } finally {
      setBusy(false)
    }
  }

  const chatExchanges = versions.filter((v) => v.source !== 'original')
  const pendingAnswers = answers.filter(
    (a) => !versions.some((v) => v.message === a.message && v.reply === a.reply),
  )

  return (
    <>
      <TouchableOpacity
        accessibilityRole="button"
        accessibilityLabel="Plan with AI"
        accessibilityHint="Opens AI trip planning chat and version history"
        activeOpacity={0.85}
        onPress={() => setOpen(true)}
        style={[
          styles.fab,
          {
            backgroundColor: colors.selected,
            bottom: insets.bottom + 64,
            right: Math.max(16, insets.right + 16),
          },
        ]}
      >
        <MessageCircle size={24} color="#ffffff" />
      </TouchableOpacity>

      <Modal
        visible={open}
        animationType={animationsDisabled ? 'none' : 'slide'}
        transparent
        onRequestClose={() => !busy && setOpen(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.backdrop}
        >
          <View
            style={[
              styles.sheet,
              {
                backgroundColor: colors.paper,
                borderColor: colors.rule,
                paddingBottom: Math.max(12, insets.bottom),
              },
            ]}
          >
            <View style={[styles.header, { borderBottomColor: colors.rule }]}>
              <View style={styles.headerTitleRow}>
                <MessageCircle size={20} color={colors.rust} />
                <Text style={[styles.title, { color: colors.ink, fontFamily: fonts.display }]}>
                  Plan with AI
                </Text>
              </View>
              <TouchableOpacity
                disabled={busy}
                accessibilityRole="button"
                accessibilityLabel="Close AI chat"
                onPress={() => setOpen(false)}
                style={[styles.closeBtn, { borderColor: colors.rule }]}
              >
                <X size={18} color={colors.dim} />
              </TouchableOpacity>
            </View>

            <View style={[styles.tabs, { borderBottomColor: colors.rule }]}>
              <TouchableOpacity
                onPress={() => setTab('chat')}
                style={[
                  styles.tabBtn,
                  {
                    backgroundColor: tab === 'chat' ? colors.selected : colors.surface,
                    borderColor: tab === 'chat' ? colors.selected : colors.rule,
                  },
                ]}
              >
                <MessageCircle size={15} color={tab === 'chat' ? '#ffffff' : colors.dim} />
                <Text
                  style={[
                    styles.tabText,
                    { color: tab === 'chat' ? '#ffffff' : colors.ink, fontFamily: fonts.body },
                  ]}
                >
                  Chat
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={() => setTab('versions')}
                style={[
                  styles.tabBtn,
                  {
                    backgroundColor: tab === 'versions' ? colors.selected : colors.surface,
                    borderColor: tab === 'versions' ? colors.selected : colors.rule,
                  },
                ]}
              >
                <History size={15} color={tab === 'versions' ? '#ffffff' : colors.dim} />
                <Text
                  style={[
                    styles.tabText,
                    { color: tab === 'versions' ? '#ffffff' : colors.ink, fontFamily: fonts.body },
                  ]}
                >
                  Versions ({versions.length})
                </Text>
              </TouchableOpacity>
            </View>

            <ScrollView
              ref={scrollRef}
              style={styles.scroll}
              contentContainerStyle={styles.scrollContent}
              keyboardShouldPersistTaps="handled"
            >
              {loading ? (
                <View style={styles.loadingRow}>
                  <ActivityIndicator size="small" color={colors.rust} />
                  <Text style={[styles.introText, { color: colors.dim, fontFamily: fonts.body }]}>
                    Loading plan history…
                  </Text>
                </View>
              ) : tab === 'chat' ? (
                <>
                  <Text style={[styles.introText, { color: colors.dim, fontFamily: fonts.body }]}>
                    AI can add or remove stops and adjust your itinerary. Your photos, rides, and
                    visited stops are protected. Each edit saves a version you can restore.
                  </Text>
                  {Boolean(routeDetails) && (
                    <View
                      style={[
                        styles.routeCard,
                        { backgroundColor: colors.surface, borderColor: colors.rule },
                      ]}
                    >
                      <Text
                        style={[styles.routeLabel, { color: colors.ink, fontFamily: fonts.body }]}
                      >
                        Route details
                      </Text>
                      <Text
                        style={[styles.routeBody, { color: colors.dim, fontFamily: fonts.body }]}
                      >
                        {routeDetails}
                      </Text>
                    </View>
                  )}

                  {chatExchanges.map((v) => (
                    <View
                      key={v.id}
                      style={[styles.exchange, { borderTopColor: colors.rule }]}
                    >
                      <Text style={[styles.exchangeRole, { color: colors.ink, fontFamily: fonts.body }]}>
                        You
                      </Text>
                      <Text style={[styles.exchangeBody, { color: colors.ink, fontFamily: fonts.body }]}>
                        {v.message}
                      </Text>
                      <Text
                        style={[
                          styles.exchangeRole,
                          styles.exchangeReplyRole,
                          { color: colors.rust, fontFamily: fonts.body },
                        ]}
                      >
                        {v.source === 'rollback' ? 'Restored plan' : 'Gemini'} · saved version{' '}
                        {versions.indexOf(v) + 1}
                      </Text>
                      <Text style={[styles.exchangeBody, { color: colors.ink, fontFamily: fonts.body }]}>
                        {v.reply}
                      </Text>
                    </View>
                  ))}

                  {pendingAnswers.map((a, idx) => (
                    <View
                      key={`${idx}-${a.message.slice(0, 12)}`}
                      style={[styles.exchange, { borderTopColor: colors.rule }]}
                    >
                      <Text style={[styles.exchangeRole, { color: colors.ink, fontFamily: fonts.body }]}>
                        You
                      </Text>
                      <Text style={[styles.exchangeBody, { color: colors.ink, fontFamily: fonts.body }]}>
                        {a.message}
                      </Text>
                      <Text
                        style={[
                          styles.exchangeRole,
                          styles.exchangeReplyRole,
                          { color: colors.rust, fontFamily: fonts.body },
                        ]}
                      >
                        Gemini
                      </Text>
                      <Text style={[styles.exchangeBody, { color: colors.ink, fontFamily: fonts.body }]}>
                        {a.reply}
                      </Text>
                    </View>
                  ))}

                  {busy && (
                    <View style={styles.loadingRow}>
                      <ActivityIndicator size="small" color={colors.rust} />
                      <Text style={[styles.introText, { color: colors.dim, fontFamily: fonts.body }]}>
                        Updating your plan…
                      </Text>
                    </View>
                  )}
                </>
              ) : (
                <>
                  <Text style={[styles.introText, { color: colors.dim, fontFamily: fonts.body }]}>
                    Restoring adds a new version. Earlier versions stay in this timeline, and logged
                    activities are protected.
                  </Text>
                  {!versions.length && (
                    <Text style={[styles.introText, { color: colors.dim, fontFamily: fonts.body }]}>
                      Your original plan will be saved with your first AI edit.
                    </Text>
                  )}
                  {[...versions].reverse().map((v) => {
                    const num = versions.indexOf(v) + 1
                    const label =
                      v.source === 'original'
                        ? 'Saved plan'
                        : v.source === 'rollback'
                          ? 'Restored plan'
                          : 'Gemini edit'
                    return (
                      <View
                        key={v.id}
                        style={[styles.versionItem, { borderLeftColor: colors.rust }]}
                      >
                        <Text style={[styles.versionTitle, { color: colors.ink, fontFamily: fonts.body }]}>
                          Version {num} · {label}
                        </Text>
                        <Text style={[styles.versionTime, { color: colors.dim, fontFamily: fonts.body }]}>
                          {new Date(v.createdAt).toLocaleString()}
                        </Text>
                        <Text style={[styles.versionMsg, { color: colors.ink, fontFamily: fonts.body }]}>
                          {v.message || v.reply}
                        </Text>
                        {canEdit && (
                          <TouchableOpacity
                            disabled={busy || loading}
                            onPress={() => setConfirmation(v.id)}
                            style={[
                              styles.restoreBtn,
                              { backgroundColor: colors.surface, borderColor: colors.rule },
                            ]}
                          >
                            <RotateCcw size={14} color={colors.ink} />
                            <Text
                              style={[styles.restoreBtnText, { color: colors.ink, fontFamily: fonts.body }]}
                            >
                              Restore this version
                            </Text>
                          </TouchableOpacity>
                        )}
                        {confirmation === v.id && (
                          <View
                            style={[
                              styles.confirmBox,
                              { backgroundColor: colors.surface, borderColor: colors.rule },
                            ]}
                          >
                            <Text
                              style={[styles.confirmText, { color: colors.ink, fontFamily: fonts.body }]}
                            >
                              Restore version {num}? Your current plan stays in history.
                            </Text>
                            <View style={styles.confirmActions}>
                              <TouchableOpacity
                                disabled={busy}
                                onPress={() => void handleChange(v.id)}
                                style={[styles.confirmPrimary, { backgroundColor: colors.selected }]}
                              >
                                <Text style={[styles.confirmPrimaryText, { fontFamily: fonts.body }]}>
                                  Restore plan
                                </Text>
                              </TouchableOpacity>
                              <TouchableOpacity
                                disabled={busy}
                                onPress={() => setConfirmation(undefined)}
                                style={[styles.confirmCancel, { borderColor: colors.rule }]}
                              >
                                <Text
                                  style={[
                                    styles.confirmCancelText,
                                    { color: colors.dim, fontFamily: fonts.body },
                                  ]}
                                >
                                  Cancel
                                </Text>
                              </TouchableOpacity>
                            </View>
                          </View>
                        )}
                      </View>
                    )
                  })}
                </>
              )}
            </ScrollView>

            {Boolean(error) && (
              <View
                style={[
                  styles.errorBox,
                  { backgroundColor: colors.surface, borderColor: colors.rust },
                ]}
              >
                <Text style={[styles.errorText, { color: colors.rust, fontFamily: fonts.body }]}>
                  {error}
                </Text>
                {needsUpgrade && (
                  <TouchableOpacity
                    accessibilityRole="button"
                    onPress={() => router.push('/paywall')}
                    style={[styles.upgradeBtn, { borderColor: colors.rust }]}
                  >
                    <Text
                      style={[
                        styles.upgradeBtnText,
                        { color: colors.rust, fontFamily: fonts.body },
                      ]}
                    >
                      Upgrade to Pro
                    </Text>
                  </TouchableOpacity>
                )}
              </View>
            )}

            {tab === 'chat' &&
              (canEdit ? (
                <View style={[styles.compose, { borderTopColor: colors.rule }]}>
                  <TextInput
                    value={message}
                    onChangeText={setMessage}
                    placeholder="Make day 2 more relaxed…"
                    placeholderTextColor={colors.dim}
                    maxLength={2000}
                    multiline
                    editable={!busy}
                    style={[
                      styles.input,
                      {
                        backgroundColor: colors.field,
                        borderColor: colors.rule,
                        color: colors.ink,
                        fontFamily: fonts.body,
                      },
                    ]}
                  />
                  <TouchableOpacity
                    accessibilityRole="button"
                    accessibilityLabel="Send plan change"
                    disabled={busy || loading || !message.trim()}
                    onPress={() => void handleChange()}
                    style={[
                      styles.sendBtn,
                      {
                        backgroundColor: colors.selected,
                        opacity: busy || loading || !message.trim() ? 0.5 : 1,
                      },
                    ]}
                  >
                    <Send size={18} color="#ffffff" />
                  </TouchableOpacity>
                </View>
              ) : (
                <View style={[styles.readOnlyBar, { borderTopColor: colors.rule }]}>
                  <Text style={[styles.introText, { color: colors.dim, fontFamily: fonts.body }]}>
                    Trip owners and editors can change and restore this plan.
                  </Text>
                </View>
              ))}
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </>
  )
}

const styles = StyleSheet.create({
  fab: {
    position: 'absolute',
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 8,
    elevation: 6,
    zIndex: 40,
  },
  backdrop: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(0,0,0,0.45)',
  },
  sheet: {
    height: '82%',
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    borderWidth: 1,
    borderBottomWidth: 0,
    overflow: 'hidden',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderBottomWidth: 1,
  },
  headerTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  title: {
    fontSize: 20,
    fontWeight: '600',
    letterSpacing: -0.4,
  },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabs: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: 1,
  },
  tabBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
  },
  tabText: {
    fontSize: 13,
    fontWeight: '600',
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    gap: 12,
  },
  loadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 8,
  },
  introText: {
    fontSize: 13,
    lineHeight: 19,
  },
  routeCard: {
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
    gap: 4,
  },
  routeLabel: {
    fontSize: 13,
    fontWeight: '700',
  },
  routeBody: {
    fontSize: 13,
    lineHeight: 18,
  },
  exchange: {
    borderTopWidth: 1,
    paddingTop: 12,
  },
  exchangeRole: {
    fontSize: 13,
    fontWeight: '700',
    marginBottom: 2,
  },
  exchangeReplyRole: {
    marginTop: 10,
  },
  exchangeBody: {
    fontSize: 14,
    lineHeight: 20,
  },
  versionItem: {
    borderLeftWidth: 2,
    paddingLeft: 12,
    paddingBottom: 8,
    gap: 4,
  },
  versionTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  versionTime: {
    fontSize: 12,
  },
  versionMsg: {
    fontSize: 14,
    lineHeight: 20,
    marginVertical: 4,
  },
  restoreBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
  },
  restoreBtnText: {
    fontSize: 12,
    fontWeight: '600',
  },
  confirmBox: {
    marginTop: 8,
    padding: 10,
    borderRadius: 8,
    borderWidth: 1,
    gap: 8,
  },
  confirmText: {
    fontSize: 13,
    lineHeight: 18,
  },
  confirmActions: {
    flexDirection: 'row',
    gap: 8,
  },
  confirmPrimary: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
  },
  confirmPrimaryText: {
    color: '#ffffff',
    fontSize: 13,
    fontWeight: '600',
  },
  confirmCancel: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
    borderWidth: 1,
  },
  confirmCancelText: {
    fontSize: 13,
    fontWeight: '600',
  },
  errorBox: {
    marginHorizontal: 16,
    marginBottom: 8,
    padding: 10,
    borderRadius: 10,
    borderWidth: 1,
  },
  errorText: {
    fontSize: 13,
    fontWeight: '600',
  },
  upgradeBtn: {
    alignSelf: 'flex-start',
    marginTop: 8,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
    borderWidth: 1.5,
  },
  upgradeBtnText: {
    fontSize: 12,
    fontWeight: '700',
  },
  compose: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
    paddingHorizontal: 14,
    paddingTop: 10,
    paddingBottom: 8,
    borderTopWidth: 1,
  },
  input: {
    flex: 1,
    minHeight: 44,
    maxHeight: 120,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
  },
  sendBtn: {
    width: 44,
    height: 44,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  readOnlyBar: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderTopWidth: 1,
  },
})
