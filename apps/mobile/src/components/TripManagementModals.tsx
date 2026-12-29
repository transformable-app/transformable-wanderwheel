import { settingsFor } from '@web/lib/wanderwheel/progressDefaults'
import { ProgressOptions } from './ProgressOptions'
import { TripCalendar } from './TripCalendar'
import { buildTripDays, plannedDistanceMeters } from '@/lib/buildTripDays'
import { useServer } from '@/config/ServerProvider'
import { changeMembership, type PendingInvite, type InviteRole } from '@web/lib/wanderwheel/client'
import React, { useEffect, useState } from 'react'
import {
  ActivityIndicator,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native'
import { router } from 'expo-router'
import { MapPin, Search, Share2, Trash2, X } from 'lucide-react-native'
import { MobileError } from '@web/lib/wanderwheel/client'
import { useTheme } from '@/theme/ThemeProvider'
import { useMotion } from '@/theme/MotionProvider'
import { fonts } from '@/theme/tokens'
import {
  useTrip,
  type PlaceMatch,
  type TripStatus,
} from '@/lib/TripContext'

export type TripManagementModalKind =
  | 'new-trip'
  | 'trip-progress'
  | 'trip-access'
  | 'delete-trip'

type Props = {
  modal: TripManagementModalKind | null
  onClose: () => void
}

const STATUS_OPTIONS: TripStatus[] = ['planned', 'active', 'completed', 'archived']

function todayIso(): string {
  const now = new Date()
  const year = now.getFullYear()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function addDaysIso(startIso: string, offsetDays: number): string {
  const base = Date.parse(startIso)
  if (Number.isNaN(base)) return todayIso()
  return new Date(base + offsetDays * 86400000).toISOString().slice(0, 10)
}

export function TripManagementModals({ modal, onClose }: Props) {
  const { colors } = useTheme()
  const { animationsDisabled } = useMotion()
  const {
    title,
    days,
    dayIndex,
    status,
    traveledDistanceM,
    progress,
    geocode,
    createTrip,
    updateTrip,
    deleteTrip,
    sendInvite,
    members,
    accessClient,
    revision,
    refresh,
    tripId,
    myRole,
    createInviteLink,
  } = useTrip()

  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [needsUpgrade, setNeedsUpgrade] = useState(false)
  const [feedback, setFeedback] = useState<string | null>(null)

  // New trip state
  const [originQuery, setOriginQuery] = useState('')
  const [originPlace, setOriginPlace] = useState<PlaceMatch | null>(null)
  const [originResults, setOriginResults] = useState<PlaceMatch[]>([])
  const [searchingOrigin, setSearchingOrigin] = useState(false)

  const [destQuery, setDestQuery] = useState('')
  const [destPlace, setDestPlace] = useState<PlaceMatch | null>(null)
  const [destResults, setDestResults] = useState<PlaceMatch[]>([])
  const [searchingDest, setSearchingDest] = useState(false)

  const [startDate, setStartDate] = useState(todayIso())
  const [endDate, setEndDate] = useState(addDaysIso(todayIso(), 3))
  const [plannedMiles, setPlannedMiles] = useState('')
  const [calendar, setCalendar] = useState<'start' | 'end' | null>(null)
  const [routeDetails, setRouteDetails] = useState('')

  const [options, setOptions] = useState(() => settingsFor('manual'))
  const initial = React.useRef({title, status, day: '', miles: ''})
  const opened = React.useRef<typeof modal>(null)
  // Trip progress state
  const [editTitle, setEditTitle] = useState(title)
  const [editStatus, setEditStatus] = useState<TripStatus>(status)
  const [editDayId, setEditDayId] = useState(days[dayIndex]?.id ?? days[0]?.id ?? '')
  const [editTraveledMiles, setEditTraveledMiles] = useState(
    String(Math.round(traveledDistanceM / 1609.344)),
  )

  const { origin: serverOrigin } = useServer()
  const [role, setRole] = useState<InviteRole>('viewer')
  const [pending, setPending] = useState<PendingInvite[]>([])
  useEffect(() => {
    if (modal !== 'trip-access' || busy || myRole !== 'owner') return
    let active = true
    accessClient()
      .invites()
      .then((items) => {
        if (active) setPending(items)
      })
      .catch(() => {
        if (active) setError('Cannot load pending invites.')
      })
    return () => {
      active = false
    }
  }, [modal, busy, myRole, accessClient])
  useEffect(() => {
    setRole('viewer')
    setPending([])
  }, [modal, tripId])
  async function manage(fn: () => Promise<unknown>) {
    setBusy(true)
    setError(null)
    try {
      await fn()
      await refresh()
    } catch {
      await refresh()
      setError('Access could not be updated. Review the list and retry.')
    } finally {
      setBusy(false)
    }
  }
  // Trip access state
  const [inviteEmail, setInviteEmail] = useState('')

  useEffect(() => {
    if (opened.current === modal) return
    opened.current = modal
    if (!modal) return
    setError(null)
    setNeedsUpgrade(false)
    setFeedback(null)
    if (modal === 'new-trip') {
      setOptions(settingsFor('manual'))
      const start = todayIso()
      setOriginQuery('')
      setOriginPlace(null)
      setOriginResults([])
      setDestQuery('')
      setDestPlace(null)
      setDestResults([])
      setStartDate(start)
      setEndDate(addDaysIso(start, 3))
      setPlannedMiles('')
      setCalendar(null)
      setRouteDetails('')
    } else if (modal === 'trip-progress') {
      setEditTitle(title)
      setEditStatus(status)
      const day = progress?.currentDayId ?? days[dayIndex]?.id ?? days[0]?.id ?? ''
      const miles = String(Number((traveledDistanceM / 1609.344).toFixed(2)))
      initial.current = {title,status,day,miles}
      setOptions(progress?.progressSettings ?? settingsFor('manual'))
      setEditDayId(day)
      setEditTraveledMiles(miles)
    } else if (modal === 'trip-access') {
      setInviteEmail('')
    }
  }, [modal, title, status, days, dayIndex, traveledDistanceM, progress])

  if (!modal) return null

  async function searchPlaces(
    query: string,
    setSearching: (v: boolean) => void,
    setResults: (v: PlaceMatch[]) => void,
  ) {
    const trimmed = query.trim()
    if (!trimmed) return
    setSearching(true)
    setError(null)
    try {
      const matches = await geocode(trimmed)
      setResults(matches.slice(0, 5))
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Place lookup failed.')
    } finally {
      setSearching(false)
    }
  }

  async function handleCreateTrip() {
    if (!originPlace) {
      setError('Search and select an origin.')
      return
    }
    if (!destPlace) {
      setError('Search and select a destination.')
      return
    }
    const startTrimmed = startDate.trim()
    const endTrimmed = endDate.trim()
    if (!/^\d{4}-\d{2}-\d{2}$/.test(startTrimmed) || !/^\d{4}-\d{2}-\d{2}$/.test(endTrimmed)) {
      setError('Enter valid YYYY-MM-DD start and end dates.')
      return
    }
    const startMs = Date.parse(startTrimmed)
    const endMs = Date.parse(endTrimmed)
    if (Number.isNaN(startMs) || Number.isNaN(endMs)) {
      setError('Enter valid YYYY-MM-DD start and end dates.')
      return
    }
    if (startTrimmed < todayIso()) {
      setError('Start date must be today or in the future.')
      return
    }
    const length = Math.round((endMs - startMs) / 86400000) + 1
    if (length < 1 || length > 365) {
      setError('Choose between 1 and 365 days.')
      return
    }
    const plannedDistanceM = plannedDistanceMeters(plannedMiles)
    if (plannedDistanceM === null) {
      setError('Enter a valid planned distance in miles.')
      return
    }

    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/New_York'
    const tripTitle = `${originPlace.city} to ${destPlace.city}`.slice(0, 100)
    const tripDays = buildTripDays(destPlace, startMs, length, tz)

    setBusy(true)
    setError(null)
    setNeedsUpgrade(false)
    try {
      await createTrip({
        progressSettings: options,
        title: tripTitle,
        origin: originPlace.name.slice(0, 100),
        originPoint: originPlace.point,
        plannedDistanceM,
        routeDetails: routeDetails.trim() || undefined,
        days: tripDays,
      })
      onClose()
    } catch (cause) {
      if (
        cause instanceof MobileError &&
        (cause.status === 402 || cause.code === 'SUBSCRIPTION_REQUIRED')
      ) {
        setError(
          cause.code === 'FREE_TRIP_LIMIT_REACHED'
            ? 'You have used all five free trips. Deleting a trip will not reset your free trip limit. Upgrade to Wanderwheel Pro for unlimited trips.'
            : 'Your free account includes one trip. Upgrade to Wanderwheel Pro for unlimited trips.',
        )
        setNeedsUpgrade(true)
      } else {
        setError(cause instanceof Error ? cause.message : 'Could not create trip.')
      }
    } finally {
      setBusy(false)
    }
  }

  async function handleUpdateProgress() {
    const miles = Number(editTraveledMiles)
    if (!Number.isFinite(miles) || miles < 0) {
      setError('Enter a valid traveled distance in miles.')
      return
    }
    const trimmedTitle = editTitle.trim()
    if (!trimmedTitle) {
      setError('Trip title cannot be empty.')
      return
    }

    setBusy(true)
    setError(null)
    try {
      await updateTrip({
        ...(trimmedTitle !== initial.current.title && {title: trimmedTitle}),
        ...(editStatus !== initial.current.status && {status: editStatus}),
        ...(editDayId !== initial.current.day && {currentDayId: editDayId}),
        ...(editTraveledMiles !== initial.current.miles && {traveledDistanceM: Math.round(miles * 1609.344)}),
        ...(myRole === 'owner' && {progressSettings: options}),
      })
      onClose()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not update trip.')
    } finally {
      setBusy(false)
    }
  }

  async function handleDeleteTrip() {
    setBusy(true)
    setError(null)
    try {
      await deleteTrip()
      onClose()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not delete trip.')
    } finally {
      setBusy(false)
    }
  }

  async function handleSendInvite() {
    const email = inviteEmail.trim()
    if (!email || !email.includes('@')) {
      setError('Enter a valid guest email address.')
      return
    }
    setBusy(true)
    setError(null)
    setFeedback(null)
    try {
      await sendInvite(email, role)
      setInviteEmail('')
      setFeedback(`Invite sent to ${email}.`)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not send invite.')
    } finally {
      setBusy(false)
    }
  }

  async function handleShareInviteLink() {
    setBusy(true)
    setError(null)
    setFeedback(null)
    try {
      const { slug, tripId, token } = await createInviteLink(role)
      if (!serverOrigin) throw Error('No server selected.')
      const url = new URL('/trips/' + encodeURIComponent(slug || tripId), serverOrigin)
      url.searchParams.set('trip', tripId)
      url.searchParams.set('invite', token)
      await Share.share({
        message: `Join my Wanderwheel trip "${title}": ${url}`,
        url: url.href,
      })
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not create invite link.')
    } finally {
      setBusy(false)
    }
  }

  const heading =
    modal === 'new-trip'
      ? 'New trip'
      : modal === 'trip-progress'
        ? 'Update trip progress'
        : modal === 'trip-access'
          ? 'Trip access'
          : 'Delete trip'

  return (
    <Modal visible transparent animationType={animationsDisabled ? 'none' : 'slide'} onRequestClose={onClose}>
      <KeyboardAvoidingView
        style={styles.backdrop}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View
          style={[
            styles.sheet,
            { backgroundColor: colors.surface, borderColor: colors.rule },
          ]}
        >
          <View style={styles.header}>
            <Text style={[styles.heading, { color: colors.ink, fontFamily: fonts.display }]}>
              {heading}
            </Text>
            <TouchableOpacity onPress={onClose} hitSlop={8}>
              <X size={20} color={colors.dim} />
            </TouchableOpacity>
          </View>

          <ScrollView style={styles.body} keyboardShouldPersistTaps="handled">
            {modal === 'new-trip' && (
              <>
                <Text style={[styles.label, { color: colors.dim, fontFamily: fonts.body }]}>
                  ORIGIN
                </Text>
                <View style={styles.searchRow}>
                  <TextInput
                    style={[
                      styles.input,
                      styles.flexInput,
                      {
                        color: colors.ink,
                        borderColor: colors.rule,
                        backgroundColor: colors.paper,
                        fontFamily: fonts.body,
                      },
                    ]}
                    placeholder="City or starting point"
                    placeholderTextColor={colors.dim}
                    value={originQuery}
                    onChangeText={(t) => {
                      setOriginQuery(t)
                      setOriginPlace(null)
                    }}
                  />
                  <TouchableOpacity
                    style={[styles.iconBtn, { backgroundColor: colors.ink }]}
                    onPress={() =>
                      void searchPlaces(originQuery, setSearchingOrigin, setOriginResults)
                    }
                    disabled={searchingOrigin}
                  >
                    {searchingOrigin ? (
                      <ActivityIndicator size="small" color={colors.paper} />
                    ) : (
                      <Search size={16} color={colors.paper} />
                    )}
                  </TouchableOpacity>
                </View>
                {originPlace && (
                  <Text style={[styles.selectedText, { color: colors.ink, fontFamily: fonts.body }]}>
                    Selected: {originPlace.name}
                  </Text>
                )}
                {originResults.map((p, i) => (
                  <TouchableOpacity
                    key={`${p.name}-${i}`}
                    style={[styles.resultRow, { borderColor: colors.rule }]}
                    onPress={() => {
                      setOriginPlace(p)
                      setOriginQuery(p.name)
                      setOriginResults([])
                    }}
                  >
                    <MapPin size={14} color={colors.rust} />
                    <Text style={[styles.resultText, { color: colors.ink, fontFamily: fonts.body }]}>
                      {p.name}
                    </Text>
                  </TouchableOpacity>
                ))}

                <Text style={[styles.label, { color: colors.dim, fontFamily: fonts.body }]}>
                  DESTINATION
                </Text>
                <View style={styles.searchRow}>
                  <TextInput
                    style={[
                      styles.input,
                      styles.flexInput,
                      {
                        color: colors.ink,
                        borderColor: colors.rule,
                        backgroundColor: colors.paper,
                        fontFamily: fonts.body,
                      },
                    ]}
                    placeholder="Destination city"
                    placeholderTextColor={colors.dim}
                    value={destQuery}
                    onChangeText={(t) => {
                      setDestQuery(t)
                      setDestPlace(null)
                    }}
                  />
                  <TouchableOpacity
                    style={[styles.iconBtn, { backgroundColor: colors.ink }]}
                    onPress={() =>
                      void searchPlaces(destQuery, setSearchingDest, setDestResults)
                    }
                    disabled={searchingDest}
                  >
                    {searchingDest ? (
                      <ActivityIndicator size="small" color={colors.paper} />
                    ) : (
                      <Search size={16} color={colors.paper} />
                    )}
                  </TouchableOpacity>
                </View>
                {destPlace && (
                  <Text style={[styles.selectedText, { color: colors.ink, fontFamily: fonts.body }]}>
                    Selected: {destPlace.name}
                  </Text>
                )}
                {destResults.map((p, i) => (
                  <TouchableOpacity
                    key={`${p.name}-${i}`}
                    style={[styles.resultRow, { borderColor: colors.rule }]}
                    onPress={() => {
                      setDestPlace(p)
                      setDestQuery(p.name)
                      setDestResults([])
                    }}
                  >
                    <MapPin size={14} color={colors.rust} />
                    <Text style={[styles.resultText, { color: colors.ink, fontFamily: fonts.body }]}>
                      {p.name}
                    </Text>
                  </TouchableOpacity>
                ))}

                <View style={styles.twoCol}>
                  {(['start', 'end'] as const).map((field) => {
                    const value = field === 'start' ? startDate : endDate
                    const label = field === 'start' ? 'Start date' : 'End date'
                    const formatted = new Date(value).toLocaleDateString(undefined, {
                      month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC',
                    })
                    return (
                      <View key={field} style={styles.col}>
                        <Text style={[styles.label, { color: colors.dim, fontFamily: fonts.body }]}>
                          {label.toUpperCase()}
                        </Text>
                        <TouchableOpacity
                          accessibilityRole="button"
                          accessibilityLabel={label + ', ' + formatted}
                          accessibilityState={{ expanded: calendar === field }}
                          onPress={() => {
                            Keyboard.dismiss()
                            setCalendar(calendar === field ? null : field)
                          }}
                        >
                          <Text style={[styles.input, { color: colors.ink, borderColor: calendar === field ? colors.ink : colors.rule, backgroundColor: colors.paper, fontFamily: fonts.body }]}>
                            {formatted}
                          </Text>
                        </TouchableOpacity>
                      </View>
                    )
                  })}
                </View>
                {calendar && (
                  <TripCalendar
                    key={calendar}
                    value={calendar === 'start' ? startDate : endDate}
                    min={calendar === 'start' ? todayIso() : startDate}
                    max={calendar === 'start' ? '9999-12-31' : addDaysIso(startDate, 364)}
                    onSelect={(date) => {
                      if (calendar === 'start') {
                        if (date > endDate || addDaysIso(date, 364) < endDate) {
                          const duration = (Date.parse(endDate) - Date.parse(startDate)) / 86400000
                          setEndDate(addDaysIso(date, duration))
                        }
                        setStartDate(date)
                      } else setEndDate(date)
                      setCalendar(null)
                      setError(null)
                    }}
                  />
                )}

                <Text style={[styles.label, { color: colors.dim, fontFamily: fonts.body }]}>
                  PLANNED DISTANCE (MILES, OPTIONAL)
                </Text>
                <TextInput
                  style={[
                    styles.input,
                    {
                      color: colors.ink,
                      borderColor: colors.rule,
                      backgroundColor: colors.paper,
                      fontFamily: fonts.body,
                    },
                  ]}
                  keyboardType="numeric"
                  value={plannedMiles}
                  onChangeText={setPlannedMiles}
                  onFocus={() => setCalendar(null)}
                />
                <Text style={{ color: colors.dim, fontFamily: fonts.body, fontSize: 13 }}>
                  Leave blank to estimate distance using Google Directions.
                </Text>

                <Text style={[styles.label, { color: colors.dim, fontFamily: fonts.body }]}>
                  ROUTE NOTES (OPTIONAL)
                </Text>
                <TextInput
                  style={[
                    styles.input,
                    {
                      color: colors.ink,
                      borderColor: colors.rule,
                      backgroundColor: colors.paper,
                      fontFamily: fonts.body,
                    },
                  ]}
                  placeholder="Scenic coastal route, rail trails..."
                  placeholderTextColor={colors.dim}
                  value={routeDetails}
                  onChangeText={setRouteDetails}
                />
              </>
            )}

            {modal === 'trip-progress' && (
              <>
                <Text style={[styles.label, { color: colors.dim, fontFamily: fonts.body }]}>
                  TRIP TITLE
                </Text>
                <TextInput
                  style={[
                    styles.input,
                    {
                      color: colors.ink,
                      borderColor: colors.rule,
                      backgroundColor: colors.paper,
                      fontFamily: fonts.body,
                    },
                  ]}
                  value={editTitle}
                  onChangeText={setEditTitle}
                />

                <Text style={[styles.label, { color: colors.dim, fontFamily: fonts.body }]}>
                  STATUS
                </Text>
                <View style={styles.chipRow}>
                  {STATUS_OPTIONS.map((opt) => {
                    const active = editStatus === opt
                    return (
                      <TouchableOpacity
                        key={opt}
                        style={[
                          styles.chip,
                          {
                            borderColor: active ? colors.rust : colors.rule,
                            backgroundColor: active ? colors.rust : colors.paper,
                          },
                        ]}
                        onPress={() => setEditStatus(opt)}
                      >
                        <Text
                          style={{
                            color: active ? colors.paper : colors.ink,
                            fontFamily: fonts.body,
                            fontSize: 12,
                            fontWeight: '700',
                            textTransform: 'capitalize',
                          }}
                        >
                          {opt}
                        </Text>
                      </TouchableOpacity>
                    )
                  })}
                </View>

                <Text style={[styles.label, { color: colors.dim, fontFamily: fonts.body }]}>
                  CURRENT DAY
                </Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.dayScroll}>
                  {days.map((d, idx) => {
                    const active = d.id === editDayId
                    return (
                      <TouchableOpacity
                        key={d.id}
                        style={[
                          styles.chip,
                          {
                            borderColor: active ? colors.ink : colors.rule,
                            backgroundColor: active ? colors.ink : colors.paper,
                            marginRight: 8,
                          },
                        ]}
                        onPress={() => setEditDayId(d.id)}
                      >
                        <Text
                          style={{
                            color: active ? colors.paper : colors.ink,
                            fontFamily: fonts.body,
                            fontSize: 12,
                            fontWeight: '600',
                          }}
                        >
                          Day {idx + 1}: {d.city}
                        </Text>
                      </TouchableOpacity>
                    )
                  })}
                </ScrollView>

                <Text style={[styles.label, { color: colors.dim, fontFamily: fonts.body }]}>
                  TRAVELED DISTANCE (MILES)
                </Text>
                <TextInput
                  style={[
                    styles.input,
                    {
                      color: colors.ink,
                      borderColor: colors.rule,
                      backgroundColor: colors.paper,
                      fontFamily: fonts.body,
                    },
                  ]}
                  keyboardType="numeric"
                  value={editTraveledMiles}
                  onChangeText={setEditTraveledMiles}
                />
              </>
            )}

            {(modal === 'new-trip' || (modal === 'trip-progress' && myRole === 'owner')) && (
              <ProgressOptions value={options} onChange={setOptions} />
            )}

            {modal === 'trip-access' && myRole === 'owner' && (
              <>
                <Text style={[styles.helperText, { color: colors.dim, fontFamily: fonts.body }]}>
                  Each link works once for 14 days. Email an invite to restrict it to one address.
                </Text>
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  {(['viewer', 'editor'] as const).map((value) => (
                    <TouchableOpacity
                      key={value}
                      disabled={busy}
                      accessibilityRole="radio"
                      accessibilityState={{ checked: role === value }}
                      onPress={() => setRole(value)}
                      style={{
                        padding: 12,
                        borderRadius: 10,
                        backgroundColor: role === value ? colors.rust : colors.surface,
                      }}
                    >
                      <Text style={{ color: role === value ? 'white' : colors.ink }}>
                        {value === 'viewer' ? 'View only' : 'Can manage'}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
                <Text style={[styles.label, { color: colors.dim, fontFamily: fonts.body }]}>
                  GUEST EMAIL
                </Text>
                <TextInput
                  style={[
                    styles.input,
                    {
                      color: colors.ink,
                      borderColor: colors.rule,
                      backgroundColor: colors.paper,
                      fontFamily: fonts.body,
                    },
                  ]}
                  placeholder="guest@example.com"
                  placeholderTextColor={colors.dim}
                  keyboardType="email-address"
                  autoCapitalize="none"
                  value={inviteEmail}
                  onChangeText={setInviteEmail}
                />
                <TouchableOpacity
                  style={[styles.primaryBtn, { backgroundColor: colors.ink }]}
                  onPress={() => void handleSendInvite()}
                  disabled={busy}
                >
                  <Text style={[styles.primaryBtnText, { color: colors.paper, fontFamily: fonts.body }]}>
                    {busy ? 'Sending...' : 'Send invite'}
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.secondaryBtn, { borderColor: colors.rule }]}
                  onPress={() => void handleShareInviteLink()}
                  disabled={busy}
                >
                  <Share2 size={16} color={colors.ink} />
                  <Text style={[styles.secondaryBtnText, { color: colors.ink, fontFamily: fonts.body }]}>
                    Share invite link
                  </Text>
                </TouchableOpacity>
                <Text style={[styles.label, { color: colors.dim }]}>PEOPLE WITH ACCESS</Text>
                {members.map((m) => (
                  <View key={m.user}>
                    <Text style={{ color: colors.ink }}>
                      {m.name || m.email || m.user} · {m.role}
                    </Text>
                    {m.role !== 'owner' && (
                      <View style={{ flexDirection: 'row', gap: 18 }}>
                        <TouchableOpacity
                          disabled={busy}
                          onPress={() =>
                            void manage(() =>
                              accessClient().members(
                                changeMembership(
                                  members,
                                  m.user,
                                  m.role === 'editor' ? 'viewer' : 'editor',
                                ),
                                revision,
                              ),
                            )
                          }
                        >
                          <Text style={{ color: colors.rust, paddingVertical: 12 }}>
                            {m.role === 'editor' ? 'Make viewer' : 'Make editor'}
                          </Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          disabled={busy}
                          onPress={() =>
                            void manage(() =>
                              accessClient().members(changeMembership(members, m.user), revision),
                            )
                          }
                        >
                          <Text style={{ color: colors.rust, paddingVertical: 12 }}>Remove</Text>
                        </TouchableOpacity>
                      </View>
                    )}
                  </View>
                ))}
                {pending.length > 0 && (
                  <Text style={[styles.label, { color: colors.dim }]}>PENDING INVITES</Text>
                )}
                {pending.map((i) => (
                  <View key={i.id}>
                    <Text style={{ color: colors.ink }}>
                      {i.email || 'Link ' + i.id.slice(0, 6)} · {i.role} · expires{' '}
                      {new Date(i.expiresAt).toLocaleDateString()}
                    </Text>
                    <TouchableOpacity
                      disabled={busy}
                      onPress={() => void manage(() => accessClient().revokeInvite(i.id))}
                    >
                      <Text style={{ color: colors.rust, paddingVertical: 12 }}>Revoke</Text>
                    </TouchableOpacity>
                  </View>
                ))}
              </>
            )}

            {modal === 'delete-trip' && (
              <Text style={[styles.helperText, { color: colors.ink, fontFamily: fonts.body }]}>
                Are you sure you want to delete "{title}"? This permanently removes the trip,
                stops, and rides.
              </Text>
            )}

            {error ? (
              <Text style={[styles.errorText, { color: colors.rust, fontFamily: fonts.body }]}>
                {error}
              </Text>
            ) : null}
            {needsUpgrade ? (
              <TouchableOpacity
                accessibilityRole="button"
                style={[styles.primaryBtn, { backgroundColor: colors.rust }]}
                onPress={() => {
                  onClose()
                  router.push('/paywall')
                }}
              >
                <Text style={[styles.primaryBtnText, { color: colors.paper, fontFamily: fonts.body }]}>
                  Upgrade to Pro
                </Text>
              </TouchableOpacity>
            ) : null}
            {feedback ? (
              <Text style={[styles.errorText, { color: colors.ink, fontFamily: fonts.body }]}>
                {feedback}
              </Text>
            ) : null}
          </ScrollView>

          {modal === 'new-trip' && (
            <TouchableOpacity
              style={[styles.primaryBtn, { backgroundColor: colors.rust }]}
              onPress={() => void handleCreateTrip()}
              disabled={busy}
            >
              <Text style={[styles.primaryBtnText, { color: colors.paper, fontFamily: fonts.body }]}>
                {busy ? 'Creating trip...' : 'Create trip'}
              </Text>
            </TouchableOpacity>
          )}

          {modal === 'trip-progress' && (
            <TouchableOpacity
              style={[styles.primaryBtn, { backgroundColor: colors.rust }]}
              onPress={() => void handleUpdateProgress()}
              disabled={busy}
            >
              <Text style={[styles.primaryBtnText, { color: colors.paper, fontFamily: fonts.body }]}>
                {busy ? 'Saving...' : 'Save progress'}
              </Text>
            </TouchableOpacity>
          )}

          {modal === 'delete-trip' && (
            <TouchableOpacity
              style={[styles.primaryBtn, { backgroundColor: colors.rust }]}
              onPress={() => void handleDeleteTrip()}
              disabled={busy}
            >
              <Trash2 size={16} color={colors.paper} />
              <Text style={[styles.primaryBtnText, { color: colors.paper, fontFamily: fonts.body }]}>
                {busy ? 'Deleting...' : 'Delete trip'}
              </Text>
            </TouchableOpacity>
          )}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  )
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'flex-end',
  },
  sheet: {
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    borderWidth: 1,
    padding: 20,
    maxHeight: '88%',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  heading: {
    fontSize: 22,
  },
  body: {
    marginBottom: 12,
  },
  label: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1.2,
    marginTop: 12,
    marginBottom: 6,
  },
  input: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
  },
  searchRow: {
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
  },
  flexInput: {
    flex: 1,
  },
  iconBtn: {
    width: 42,
    height: 42,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  selectedText: {
    fontSize: 12,
    marginTop: 4,
    fontWeight: '600',
  },
  resultRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 8,
    borderBottomWidth: 1,
  },
  resultText: {
    fontSize: 13,
    flex: 1,
  },
  twoCol: {
    flexDirection: 'row',
    gap: 10,
  },
  col: {
    flex: 1,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  dayScroll: {
    flexDirection: 'row',
  },
  chip: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  helperText: {
    fontSize: 14,
    lineHeight: 20,
    marginBottom: 8,
  },
  errorText: {
    fontSize: 13,
    marginTop: 10,
  },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderRadius: 12,
    paddingVertical: 13,
    marginTop: 8,
  },
  primaryBtnText: {
    fontSize: 15,
    fontWeight: '700',
  },
  secondaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderRadius: 12,
    borderWidth: 1,
    paddingVertical: 12,
    marginTop: 10,
  },
  secondaryBtnText: {
    fontSize: 14,
    fontWeight: '700',
  },
})
