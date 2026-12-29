import React, { useEffect, useMemo, useRef, useState } from 'react'
import {
  ActivityIndicator,
  Alert,
  useWindowDimensions,
  Image,
  KeyboardAvoidingView,
  FlatList,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native'
import * as ImagePicker from 'expo-image-picker'
import { formatMediaDuration, isMediaProcessing, MEDIA_POLL_MS } from '@web/lib/wanderwheel/mediaLimits'
import { MediaVideo } from '@/components/MediaVideo'
import { useRouter } from 'expo-router'
import { uuid } from 'expo-modules-core'
import { useSession } from '@/auth/AuthProvider'
import {
  isMediaSubscriptionError,
  isMediaUploadPaywalled,
  mediaAssetError,
  MEDIA_ENTRY_LIMIT_MESSAGE,
  showProMediaUpgradeAlert,
} from '@/lib/mediaUploadGate'
import {
  Bike,
  Camera,
  CheckCircle2,
  Clock,
  MapPin,
  Play,
  Search,
  Timer,
  Trash2,
  X,
} from 'lucide-react-native'
import { useTheme } from '@/theme/ThemeProvider'
import { useMotion } from '@/theme/MotionProvider'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { fonts } from '@/theme/tokens'
import { useTrip, type PlaceMatch } from '@/lib/TripContext'
import { buildZonedInstant } from '@/lib/buildZonedInstant'
import type { TimelineItem } from '@/components/TimelineEntry'
import { ReminderControl } from '@/components/ReminderControl'
import { useServer } from '@/config/ServerProvider'
import { reminderScopeKey } from '@/lib/reminderSchedule'
import { disableItemReminder, refreshItemReminderTime } from '@/lib/reminders'

export type TripModalKind =
  | 'add-stop'
  | 'log-stop'
  | 'log-ride'
  | 'reschedule'
  | 'details'
  | 'delete'

export type TripModalState = {
  kind: TripModalKind
  item?: TimelineItem
} | null

type Props = {
  modal: TripModalState
  onChangeModal: (next: TripModalState) => void
}

function formatClock(iso?: string | null, timeZone?: string) {
  if (!iso) return ''
  try {
    return new Date(iso).toLocaleTimeString([], {
      hour: 'numeric',
      minute: '2-digit',
      ...(timeZone ? { timeZone } : {}),
    })
  } catch {
    return new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
  }
}

function defaultTimeValue(iso?: string | null, timeZone?: string) {
  if (!iso) return '12:00'
  try {
    return new Date(iso).toLocaleTimeString('en-GB', {
      hour: '2-digit',
      minute: '2-digit',
      ...(timeZone ? { timeZone } : {}),
    })
  } catch {
    return '12:00'
  }
}

function makeClientId(): string {
  // React Native has no global crypto.randomUUID, and the mobile API requires a
  // UUID clientId, so always use the native generator from expo-modules-core.
  return uuid.v4()
}

function mediaFilename(asset: ImagePicker.ImagePickerAsset) {
  if (asset.fileName) return asset.fileName
  const ext = asset.type === 'video' ? 'mp4' : 'jpg'
  return `media-${Date.now()}.${ext}`
}

function mediaMimeType(asset: ImagePicker.ImagePickerAsset) {
  if (asset.mimeType) return asset.mimeType
  return asset.type === 'video' ? 'video/mp4' : 'image/jpeg'
}


export function TripModals({ modal, onChangeModal }: Props) {
  const { colors } = useTheme()
  const { animationsDisabled } = useMotion()
  const insets = useSafeAreaInsets()
  const router = useRouter()
  const { session, refresh: refreshSession } = useSession()
  const { origin } = useServer()
  const reminderScope = origin && session?.id ? reminderScopeKey(origin, session.id) : null
  const {
    days,
    dayIndex,
    setDayIndex,
    timeline,
    isDemo,
    canEdit,
    createStop,
    updateStop,
    deleteStop,
    createRide,
    updateRide,
    deleteRide,
    geocode,
    uploadMedia,
    getMediaURL,
    deleteStopMedia,
    deleteRideMedia,
    setRideActive,
    tripId,
  } = useTrip()

  const currentDay = days[dayIndex] ?? days[0]
  const item = modal?.item
  const existing = item?.revision !== undefined

  const [name, setName] = useState('')
  const [selectedPoint, setSelectedPoint] = useState<[number, number] | undefined>(undefined)
  const [selectedDayId, setSelectedDayId] = useState(currentDay?.id ?? '')
  const [time, setTime] = useState('12:00')
  const [distance, setDistance] = useState('')
  const [duration, setDuration] = useState('')
  const [note, setNote] = useState('')
  const [pickedAssets, setPickedAssets] = useState<ImagePicker.ImagePickerAsset[]>([])
  const [searchResults, setSearchResults] = useState<PlaceMatch[]>([])
  const [searching, setSearching] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const { width: pageWidth } = useWindowDimensions()
  const [photoURLs, setPhotoURLs] = useState<Array<Awaited<ReturnType<typeof getMediaURL>>>>([])
  const [viewingPhoto, setViewingPhoto] = useState<number | null>(null)
  const closingViewer = useRef(false)

  function closePhotoViewer() {
    closingViewer.current = true
    setViewingPhoto(null)
  }

  // Ride timer state
  const [timerStart, setTimerStart] = useState<number | undefined>(undefined)
  const [seconds, setSeconds] = useState(0)
  const [reviewTimer, setReviewTimer] = useState(false)

  useEffect(() => {
    if (!timerStart) return
    setRideActive(true)
    return () => setRideActive(false)
  }, [timerStart, setRideActive])

  useEffect(() => {
    if (!timerStart) return
    const id = setInterval(() => {
      setSeconds(Math.max(0, Math.floor((Date.now() - timerStart) / 1000)))
    }, 1000)
    return () => clearInterval(id)
  }, [timerStart])

  // Reset form state whenever modal opens/changes
  useEffect(() => {
    if (!modal) {
      setTimerStart(undefined)
      setSeconds(0)
      setReviewTimer(false)
      setError(null)
      setPickedAssets([])
      setSearchResults([])
      return
    }
    setError(null)
    setPickedAssets([])
    setSearchResults([])
    setTimerStart(undefined)
    setSeconds(0)
    setReviewTimer(false)

    const targetItem = modal.item
    const itemDay = days.find((d) => d.id === targetItem?.dayId) ?? currentDay
    setSelectedDayId(itemDay?.id ?? '')

    const iso = targetItem?.visitedAt || targetItem?.scheduledAt || targetItem?.startedAt
    setTime(defaultTimeValue(iso, itemDay?.timeZone))
    setNote(targetItem?.note ?? '')
    setSelectedPoint(targetItem?.point)

    if (modal.kind === 'log-ride') {
      const defaultTrail = !targetItem && !isDemo
        ? timeline.find((p) => p.kind === 'trail' && p.discoveryId && p.status !== 'logged')
        : undefined
      setName(targetItem?.name ?? defaultTrail?.name ?? '')
      setDistance(
        targetItem?.distanceM ? (targetItem.distanceM / 1609.344).toFixed(2) : '',
      )
      setDuration(
        targetItem?.durationS ? String(Math.max(1, Math.round(targetItem.durationS / 60))) : '',
      )
    } else {
      setName(targetItem?.name ?? '')
      setDistance('')
      setDuration('')
    }
  }, [modal, currentDay, days, isDemo, timeline])

  // Debounced place search for Add stop / Log stop without an existing item
  const showPlaceSearch =
    !item && (modal?.kind === 'add-stop' || modal?.kind === 'log-stop') && !isDemo

  useEffect(() => {
    if (!showPlaceSearch) return
    const q = name.trim()
    if (q.length < 2) {
      setSearchResults([])
      return
    }
    let cancelled = false
    const handle = setTimeout(async () => {
      setSearching(true)
      try {
        const results = await geocode(q)
        if (!cancelled) setSearchResults(results.slice(0, 5))
      } catch {
        if (!cancelled) setSearchResults([])
      } finally {
        if (!cancelled) setSearching(false)
      }
    }, 300)
    return () => {
      cancelled = true
      clearTimeout(handle)
    }
  }, [name, showPlaceSearch, geocode])

  useEffect(() => {
    let cancelled = false
    let timer: ReturnType<typeof setTimeout> | undefined
    setPhotoURLs([])
    setViewingPhoto(null)
    const ids = modal?.kind === 'details' ? modal.item?.mediaIds ?? [] : []
    if (ids.length === 0 || isDemo) return
    type Loaded = Awaited<ReturnType<typeof getMediaURL>>
    const poll = (urls: Loaded[]) => {
      if (!urls.some((url) => isMediaProcessing(url?.processingStatus))) return
      timer = setTimeout(async () => {
        const next = await Promise.all(urls.map(async (url, i) =>
          isMediaProcessing(url?.processingStatus)
            ? (await getMediaURL(ids[i]).catch(() => null)) ?? url
            : url,
        ))
        if (cancelled) return
        setPhotoURLs((current) => current.map((url, i) =>
          isMediaProcessing(url?.processingStatus) ? next[i] : url,
        ))
        poll(next)
      }, MEDIA_POLL_MS)
    }
    Promise.all(ids.map((id) => getMediaURL(id).catch(() => null))).then((urls) => {
      if (cancelled) return
      setPhotoURLs(urls)
      poll(urls)
    })
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [modal?.kind, modal?.item?.id, modal?.item?.mediaIds, isDemo, getMediaURL])

  const modalTitle = useMemo(() => {
    if (!modal) return ''
    switch (modal.kind) {
      case 'add-stop':
        return item ? 'Add to itinerary' : 'Add stop'
      case 'log-stop':
        return 'Log stop'
      case 'log-ride':
        return 'Log ride'
      case 'reschedule':
        return 'Reschedule'
      case 'details':
        return item?.name ?? 'Stop details'
      case 'delete':
        return item?.kind === 'ride' ? 'Delete ride' : 'Delete stop'
    }
  }, [modal, item])

  function openPaywall() {
    // A route pushed under an open native modal stays hidden behind it.
    onChangeModal(null)
    router.push('/paywall')
  }

  async function pickMedia() {
    if (isMediaUploadPaywalled(session, isDemo)) {
      showProMediaUpgradeAlert(openPaywall)
      return
    }
    const remaining = 20 - (item?.mediaIds?.length ?? 0) - pickedAssets.length
    if (remaining <= 0) {
      setError(MEDIA_ENTRY_LIMIT_MESSAGE)
      return
    }
    try {
      const res = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images', 'videos'],
        allowsMultipleSelection: true,
        selectionLimit: remaining,
        preferredAssetRepresentationMode: ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
        quality: 0.85,
      })
      if (res.canceled || res.assets.length === 0) return
      const accepted = res.assets.filter((asset) => !mediaAssetError(asset))
      setError(res.assets.map(mediaAssetError).find(Boolean) ?? null)
      setPickedAssets((prev) => [...prev, ...accepted.slice(0, remaining)])
    } catch {
      setError('Could not open your media library. Try again.')
    }
  }

  async function uploadPickedAssets(existingCount: number): Promise<string[] | null> {
    if (isMediaUploadPaywalled(session, isDemo)) {
      showProMediaUpgradeAlert(openPaywall)
      return null
    }
    if (existingCount + pickedAssets.length > 20) {
      throw new Error(MEDIA_ENTRY_LIMIT_MESSAGE)
    }
    const uploadedIds: string[] = []
    for (const asset of pickedAssets) {
      const assetError = mediaAssetError(asset)
      if (assetError) throw new Error(assetError)
    }
    for (const asset of pickedAssets) {
      try {
        const id = await uploadMedia(asset.uri, mediaFilename(asset), mediaMimeType(asset))
        uploadedIds.push(id)
      } catch (err) {
        if (isMediaSubscriptionError(err)) {
          setPickedAssets([])
          void refreshSession().catch(() => {})
          showProMediaUpgradeAlert(openPaywall)
          return null
        }
        throw err
      }
    }
    return uploadedIds
  }

  async function handleSave() {
    if (!modal || modal.kind === 'details' || modal.kind === 'delete') return
    setError(null)

    const trimmedName = name.trim()
    if (!trimmedName) {
      setError(modal.kind === 'log-ride' ? 'Enter a ride name.' : 'Enter a place name.')
      return
    }

    const targetDay = days.find((d) => d.id === selectedDayId) ?? currentDay
    if (!targetDay) {
      setError('Select a trip day.')
      return
    }

    let when: string
    try {
      when = buildZonedInstant(targetDay.date, time, targetDay.timeZone)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Enter a valid time.')
      return
    }

    if (modal.kind === 'log-ride') {
      const distNum = Number(distance)
      const durNum = Number(duration)
      if (!Number.isFinite(distNum) || distNum <= 0) {
        setError('Enter a valid distance in miles.')
        return
      }
      if (!Number.isFinite(durNum) || durNum < 1 || durNum > 1440) {
        setError('Enter a valid duration in minutes (1–1440).')
        return
      }
    }

    setBusy(true)
    try {
      let uploadedIds: string[] = []
      if (!isDemo && pickedAssets.length > 0) {
        const ids = await uploadPickedAssets(item?.mediaIds?.length ?? 0)
        if (ids === null) {
          setError('Media uploads need Wanderwheel Pro. Your media was removed; tap Save to keep this entry without it.')
          return
        }
        uploadedIds = ids
      }
      const mediaIds = [...(item?.mediaIds ?? []), ...uploadedIds]
      const clientId = makeClientId()
      const discoveryId = item?.discoveryId || (!existing ? item?.id : undefined)

      if (modal.kind === 'log-ride') {
        await createRide({
          dayId: targetDay.id,
          name: trimmedName,
          startedAt: when,
          distanceM: Math.round(Number(distance) * 1609.344),
          durationS: Math.round(Number(duration) * 60),
          source: reviewTimer ? 'timer' : 'manual',
          note: note.trim(),
          clientId,
          stopId: existing ? item?.id : undefined,
          discoveryId,
          ...(mediaIds.length ? { mediaIds } : {}),
        })
        if (existing && item && reminderScope && tripId) {
          await disableItemReminder(reminderScope, tripId, item).catch(() => {})
        }
      } else {
        const patch =
          modal.kind === 'log-stop'
            ? {
                visitedAt: when,
                note: note.trim(),
                ...(mediaIds.length ? { mediaIds } : {}),
              }
            : {
                scheduledAt: when,
                note: note.trim(),
                dayId: targetDay.id,
                ...(mediaIds.length ? { mediaIds } : {}),
              }

        if (existing && item) {
          await updateStop(item.id, patch, item.revision!)
          if (reminderScope && tripId) {
            if (modal.kind === 'log-stop') {
              await disableItemReminder(reminderScope, tripId, item).catch(() => {})
            } else {
              await refreshItemReminderTime(reminderScope, tripId, { ...item, ...patch }).catch(() => {})
            }
          }
        } else {
          await createStop({
            dayId: targetDay.id,
            name: trimmedName,
            kind: (item?.kind as 'event' | 'trail' | 'stop' | 'camp') || 'stop',
            ...patch,
            clientId,
            discoveryId,
            point: selectedPoint,
            ...(mediaIds.length ? { mediaIds } : {}),
          })
        }
      }

      const targetIdx = days.findIndex((d) => d.id === targetDay.id)
      if (targetIdx >= 0) setDayIndex(targetIdx)
      onChangeModal(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save changes.')
    } finally {
      setBusy(false)
    }
  }

  async function handleUploadDetailMedia() {
    if (!item || item.revision === undefined || pickedAssets.length === 0) return
    setError(null)
    setBusy(true)
    try {
      const added = await uploadPickedAssets(item.mediaIds?.length ?? 0)
      if (added === null) {
        setError('Media uploads need Wanderwheel Pro.')
        return
      }
      const mediaIds = [...new Set([...(item.mediaIds ?? []), ...added])]
      if (item.kind === 'ride') {
        await updateRide(item.id, { mediaIds }, item.revision)
      } else {
        await updateStop(item.id, { mediaIds }, item.revision)
      }
      onChangeModal({
        kind: 'details',
        item: { ...item, mediaIds, revision: item.revision + 1 },
      })
      setPickedAssets([])
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not upload media.')
    } finally {
      setBusy(false)
    }
  }

  function confirmDeletePhoto(mediaId: string, kind = 'photo') {
    Alert.alert(
      `Delete ${kind}?`,
      `This ${kind} will be permanently removed from this entry. This cannot be undone.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => void handleDeletePhoto(mediaId),
        },
      ],
    )
  }

  async function handleDeletePhoto(mediaId: string) {
    if (!item || item.revision === undefined) return
    setError(null)
    setBusy(true)
    try {
      const mediaIds = (item.mediaIds ?? []).filter((m) => m !== mediaId)
      if (item.kind === 'ride') {
        await deleteRideMedia(item.id, mediaId, item.revision)
      } else {
        await deleteStopMedia(item.id, mediaId, item.revision)
      }
      const deletedIndex = (item.mediaIds ?? []).indexOf(mediaId)
      if (viewingPhoto !== null && deletedIndex >= 0) {
        if (viewingPhoto === deletedIndex) closePhotoViewer()
        else if (viewingPhoto > deletedIndex) setViewingPhoto(viewingPhoto - 1)
      }
      onChangeModal({
        kind: 'details',
        item: { ...item, mediaIds, revision: item.revision + 1 },
      })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete photo.')
    } finally {
      setBusy(false)
    }
  }

  async function handleDelete() {
    if (!item) return
    setError(null)
    setBusy(true)
    try {
      const rev = item.revision ?? 1
      if (item.kind === 'ride') {
        await deleteRide(item.id, rev)
      } else {
        await deleteStop(item.id, rev)
      }
      if (reminderScope && tripId) await disableItemReminder(reminderScope, tripId, item).catch(() => {})
      onChangeModal(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete entry.')
    } finally {
      setBusy(false)
    }
  }

  if (!modal || (!canEdit && modal.kind !== 'details')) return null

  const isForm = ['add-stop', 'log-stop', 'log-ride', 'reschedule'].includes(modal.kind)
  const itemDay = days.find((d) => d.id === item?.dayId) ?? currentDay
  const itemIso = item?.visitedAt || item?.scheduledAt || item?.startedAt

  return (
    <Modal
      visible={!!modal}
      animationType={animationsDisabled ? 'none' : 'slide'}
      transparent
      onRequestClose={() => {
        if (viewingPhoto !== null) closePhotoViewer()
        else if (!busy) onChangeModal(null)
      }}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.backdrop}
        pointerEvents={viewingPhoto !== null ? 'none' : 'auto'}
        accessibilityElementsHidden={viewingPhoto !== null}
        importantForAccessibility={viewingPhoto !== null ? 'no-hide-descendants' : 'auto'}
      >
        <View style={[styles.sheet, { backgroundColor: colors.paper, borderColor: colors.rule }]}>
          <View style={[styles.header, { borderBottomColor: colors.rule }]}>
            <Text numberOfLines={1} style={[styles.title, { color: colors.ink, fontFamily: fonts.display }]}>
              {modalTitle}
            </Text>
            <TouchableOpacity
              disabled={busy}
              onPress={() => onChangeModal(null)}
              style={[styles.closeBtn, { borderColor: colors.rule }]}
            >
              <X size={18} color={colors.dim} />
            </TouchableOpacity>
          </View>

          <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
            {error && (
              <View style={[styles.errorBox, { backgroundColor: colors.surface, borderColor: colors.rust }]}>
                <Text style={[styles.errorText, { color: colors.rust, fontFamily: fonts.body }]}>
                  {error}
                </Text>
              </View>
            )}

            {modal.kind === 'details' && item && (
              <View style={styles.sectionGap}>
                <View style={styles.metaRow}>
                  <View style={[styles.kindPill, { backgroundColor: colors.hero }]}>
                    <Text style={[styles.kindText, { color: colors.rust, fontFamily: fonts.body }]}>
                      {item.kind.toUpperCase()}
                    </Text>
                  </View>
                  {item.status === 'logged' && (
                    <View style={styles.statusRow}>
                      <CheckCircle2 size={15} color={colors.done} />
                      <Text style={[styles.metaText, { color: colors.done, fontFamily: fonts.body }]}>
                        Logged
                      </Text>
                    </View>
                  )}
                </View>

                <Text style={[styles.metaText, { color: colors.dim, fontFamily: fonts.body }]}>
                  {itemDay?.city}
                  {itemIso ? ` · ${formatClock(itemIso, itemDay?.timeZone)}` : ''}
                  {item.distanceM ? ` · ${(item.distanceM / 1609.344).toFixed(1)} mi` : ''}
                  {item.durationS ? ` · ${Math.max(1, Math.round(item.durationS / 60))} min` : ''}
                </Text>

                <ReminderControl scope={reminderScope} tripId={tripId} item={item} />

                {!!item.note && (
                  <View style={[styles.noteBox, { backgroundColor: colors.surface, borderColor: colors.rule }]}>
                    <Text style={[styles.noteText, { color: colors.ink, fontFamily: fonts.body }]}>
                      {item.note}
                    </Text>
                  </View>
                )}

                {!!item.mediaIds?.length && (
                  <View style={styles.gallerySection}>
                    <Text style={[styles.metaText, { color: colors.dim, fontFamily: fonts.body }]}>
                      Media · {item.mediaIds.length}
                    </Text>
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.galleryRow}>
                      {item.mediaIds.map((id, index) => {
                        const photo = photoURLs[index]
                        return (
                          <View key={`${id}-${index}`} style={styles.photoThumbWrap}>
                            <TouchableOpacity
                              accessibilityRole="button"
                              accessibilityLabel={
                                photo?.kind === 'video'
                                  ? `Play video ${index + 1} of ${item.mediaIds?.length ?? 0}`
                                  : `View photo ${index + 1} of ${item.mediaIds?.length ?? 0}`
                              }
                              disabled={!photo}
                              onPress={() => {
                                closingViewer.current = false
                                setViewingPhoto(index)
                              }}
                              style={[styles.photoThumb, { backgroundColor: colors.surface, borderColor: colors.rule }]}
                            >
                              {isMediaProcessing(photo?.processingStatus) ? (
                                <View style={{ alignItems: 'center', gap: 4 }}>
                                  <ActivityIndicator color={colors.rust} />
                                  <Text style={{ color: colors.dim, fontSize: 11 }}>Processing</Text>
                                </View>
                              ) : photo?.processingStatus === 'failed' ? (
                                <Text style={{ color: colors.dim, fontSize: 11, textAlign: 'center' }}>
                                  Video failed
                                </Text>
                              ) : photo?.kind === 'video' ? (
                                <>
                                  {photo.poster && (
                                    <Image source={{ uri: photo.poster }} style={StyleSheet.absoluteFill} />
                                  )}
                                  <View style={styles.videoBadge}>
                                    <Play size={16} color="#ffffff" />
                                    {photo.durationSeconds !== undefined && (
                                      <Text style={styles.videoBadgeText}>
                                        {formatMediaDuration(photo.durationSeconds)}
                                      </Text>
                                    )}
                                  </View>
                                </>
                              ) : photo ? (
                                <Image
                                  source={{ uri: photo.thumbnail }}
                                  style={styles.photoThumbImage}
                                  onError={() => setPhotoURLs((current) => current.map((value, i) =>
                                    i !== index || value !== photo ? value :
                                      photo.thumbnail === photo.full ? null : { ...photo, thumbnail: photo.full }
                                  ))}
                                />
                              ) : photo === null || isDemo ? (
                                <Text style={{ color: colors.dim }}>Unavailable</Text>
                              ) : <ActivityIndicator color={colors.rust} />}
                            </TouchableOpacity>
                            {canEdit && !isDemo && item.revision !== undefined && (
                              <TouchableOpacity
                                accessibilityRole="button"
                                accessibilityLabel={`Delete ${photo?.kind === 'video' ? 'video' : 'photo'} ${index + 1}`}
                                disabled={busy}
                                onPress={() => confirmDeletePhoto(id, photo?.kind === 'video' ? 'video' : 'photo')}
                                style={styles.photoDeleteBadge}
                              >
                                <Trash2 size={12} color="#ffffff" />
                              </TouchableOpacity>
                            )}
                          </View>
                        )
                      })}
                    </ScrollView>
                  </View>
                )}

                {canEdit && !isDemo && item.revision !== undefined && (
                  <View style={styles.sectionGap}>
                    <TouchableOpacity
                      disabled={busy}
                      onPress={pickMedia}
                      style={[styles.outlineBtn, { borderColor: colors.rule, backgroundColor: colors.surface }]}
                    >
                      <Camera size={16} color={colors.rust} />
                      <Text style={[styles.outlineBtnText, { color: colors.ink, fontFamily: fonts.body }]}>
                        {pickedAssets.length > 0
                          ? `${pickedAssets.length} media file(s) selected`
                          : 'Add media'}
                      </Text>
                    </TouchableOpacity>
                    {pickedAssets.length > 0 && (
                      <TouchableOpacity
                        disabled={busy}
                        onPress={handleUploadDetailMedia}
                        style={[styles.primaryBtn, { backgroundColor: colors.rust }]}
                      >
                        {busy ? (
                          <ActivityIndicator color="#ffffff" />
                        ) : (
                          <Text style={[styles.primaryBtnText, { fontFamily: fonts.body }]}>
                            Upload media
                          </Text>
                        )}
                      </TouchableOpacity>
                    )}
                  </View>
                )}

                {canEdit && item.status !== 'logged' && item.kind !== 'ride' && (
                  <View style={styles.sectionGap}>
                    <TouchableOpacity
                      disabled={busy}
                      onPress={() =>
                        onChangeModal({
                          kind: item.kind === 'trail' ? 'log-ride' : 'log-stop',
                          item,
                        })
                      }
                      style={[styles.primaryBtn, { backgroundColor: colors.rust }]}
                    >
                      {item.kind === 'trail' ? (
                        <Bike size={17} color="#ffffff" />
                      ) : (
                        <MapPin size={17} color="#ffffff" />
                      )}
                      <Text style={[styles.primaryBtnText, { fontFamily: fonts.body }]}>
                        Log {item.kind === 'trail' ? 'ride' : 'stop'}
                      </Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      disabled={busy}
                      onPress={() =>
                        onChangeModal({
                          kind: existing ? 'reschedule' : 'add-stop',
                          item,
                        })
                      }
                      style={[styles.outlineBtn, { borderColor: colors.rule, backgroundColor: colors.surface }]}
                    >
                      <Clock size={16} color={colors.ink} />
                      <Text style={[styles.outlineBtnText, { color: colors.ink, fontFamily: fonts.body }]}>
                        {existing ? 'Reschedule' : 'Add to itinerary'}
                      </Text>
                    </TouchableOpacity>
                  </View>
                )}

                {canEdit && (item.revision !== undefined || isDemo) && (
                  <TouchableOpacity
                    disabled={busy}
                    onPress={() => onChangeModal({ kind: 'delete', item })}
                    style={[styles.dangerBtn, { borderColor: colors.rust }]}
                  >
                    <Trash2 size={16} color={colors.rust} />
                    <Text style={[styles.dangerBtnText, { color: colors.rust, fontFamily: fonts.body }]}>
                      Delete {item.kind === 'ride' ? 'ride' : 'stop'}
                    </Text>
                  </TouchableOpacity>
                )}
              </View>
            )}

            {modal.kind === 'delete' && item && (
              <View style={styles.sectionGap}>
                <Text style={[styles.confirmText, { color: colors.ink, fontFamily: fonts.body }]}>
                  Permanently delete “{item.name}”?
                  {item.kind === 'ride' ? '' : ' Any linked ride will stay in your logbook.'}
                </Text>
                <Text style={[styles.metaText, { color: colors.dim, fontFamily: fonts.body }]}>
                  This cannot be undone.
                </Text>
                <TouchableOpacity
                  disabled={busy}
                  onPress={handleDelete}
                  style={[styles.primaryBtn, { backgroundColor: colors.rust }]}
                >
                  {busy ? (
                    <ActivityIndicator color="#ffffff" />
                  ) : (
                    <Text style={[styles.primaryBtnText, { fontFamily: fonts.body }]}>
                      Delete permanently
                    </Text>
                  )}
                </TouchableOpacity>
                <TouchableOpacity
                  disabled={busy}
                  onPress={() => onChangeModal(null)}
                  style={[styles.outlineBtn, { borderColor: colors.rule, backgroundColor: colors.surface }]}
                >
                  <Text style={[styles.outlineBtnText, { color: colors.ink, fontFamily: fonts.body }]}>
                    Cancel
                  </Text>
                </TouchableOpacity>
              </View>
            )}

            {isForm && (
              <View style={styles.sectionGap}>
                <View style={styles.field}>
                  <Text style={[styles.label, { color: colors.dim, fontFamily: fonts.body }]}>
                    {modal.kind === 'log-ride' ? 'Ride name' : 'Place'}
                  </Text>
                  <View style={[styles.inputWrap, { backgroundColor: colors.surface, borderColor: colors.rule }]}>
                    {showPlaceSearch && <Search size={16} color={colors.dim} />}
                    <TextInput
                      value={name}
                      onChangeText={(text) => {
                        setName(text)
                        if (showPlaceSearch) setSelectedPoint(undefined)
                      }}
                      editable={!item}
                      placeholder={
                        showPlaceSearch
                          ? 'Search place, city, or ZIP code'
                          : modal.kind === 'log-ride'
                            ? 'Ride name'
                            : 'Place name'
                      }
                      placeholderTextColor={colors.dim}
                      maxLength={100}
                      style={[styles.input, { color: colors.ink, fontFamily: fonts.body }]}
                    />
                    {searching && <ActivityIndicator size="small" color={colors.rust} />}
                  </View>
                  {showPlaceSearch && searchResults.length > 0 && (
                    <View style={[styles.suggestions, { backgroundColor: colors.surface, borderColor: colors.rule }]}>
                      {searchResults.map((match) => (
                        <TouchableOpacity
                          key={`${match.name}-${match.point.join(',')}`}
                          onPress={() => {
                            setName(match.name)
                            setSelectedPoint(match.point)
                            setSearchResults([])
                          }}
                          style={[styles.suggestionRow, { borderBottomColor: colors.rule }]}
                        >
                          <MapPin size={14} color={colors.rust} />
                          <Text
                            numberOfLines={1}
                            style={[styles.suggestionText, { color: colors.ink, fontFamily: fonts.body }]}
                          >
                            {match.name}
                          </Text>
                        </TouchableOpacity>
                      ))}
                    </View>
                  )}
                </View>

                <View style={styles.field}>
                  <Text style={[styles.label, { color: colors.dim, fontFamily: fonts.body }]}>
                    Trip day
                  </Text>
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={styles.dayPills}
                  >
                    {days.map((d) => {
                      const active = d.id === selectedDayId
                      const disabled = existing && item?.kind === 'trail'
                      return (
                        <TouchableOpacity
                          key={d.id}
                          disabled={disabled}
                          onPress={() => setSelectedDayId(d.id)}
                          style={[
                            styles.dayPill,
                            {
                              backgroundColor: active ? colors.rust : colors.surface,
                              borderColor: active ? colors.rust : colors.rule,
                              opacity: disabled && !active ? 0.5 : 1,
                            },
                          ]}
                        >
                          <Text
                            style={[
                              styles.dayPillText,
                              { color: active ? '#ffffff' : colors.ink, fontFamily: fonts.body },
                            ]}
                          >
                            {d.date} · {d.city}
                          </Text>
                        </TouchableOpacity>
                      )
                    })}
                  </ScrollView>
                </View>

                <View style={styles.field}>
                  <Text style={[styles.label, { color: colors.dim, fontFamily: fonts.body }]}>
                    Local time (HH:MM)
                  </Text>
                  <TextInput
                    value={time}
                    onChangeText={setTime}
                    placeholder="12:00"
                    placeholderTextColor={colors.dim}
                    style={[
                      styles.standaloneInput,
                      { backgroundColor: colors.surface, borderColor: colors.rule, color: colors.ink, fontFamily: fonts.body },
                    ]}
                  />
                </View>

                {modal.kind === 'log-ride' && (
                  <>
                    <View style={styles.rowFields}>
                      <View style={[styles.field, styles.halfField]}>
                        <Text style={[styles.label, { color: colors.dim, fontFamily: fonts.body }]}>
                          Distance (mi)
                        </Text>
                        <TextInput
                          value={distance}
                          onChangeText={setDistance}
                          keyboardType="decimal-pad"
                          placeholder="12.5"
                          placeholderTextColor={colors.dim}
                          style={[
                            styles.standaloneInput,
                            { backgroundColor: colors.surface, borderColor: colors.rule, color: colors.ink, fontFamily: fonts.body },
                          ]}
                        />
                      </View>
                      <View style={[styles.field, styles.halfField]}>
                        <Text style={[styles.label, { color: colors.dim, fontFamily: fonts.body }]}>
                          Duration (min)
                        </Text>
                        <TextInput
                          value={duration}
                          onChangeText={setDuration}
                          keyboardType="number-pad"
                          placeholder="45"
                          placeholderTextColor={colors.dim}
                          style={[
                            styles.standaloneInput,
                            { backgroundColor: colors.surface, borderColor: colors.rule, color: colors.ink, fontFamily: fonts.body },
                          ]}
                        />
                      </View>
                    </View>

                    <TouchableOpacity
                      onPress={() => {
                        if (timerStart) {
                          setTimerStart(undefined)
                          setReviewTimer(true)
                          setDuration(String(Math.max(1, Math.round(seconds / 60))))
                        } else {
                          setSeconds(0)
                          setReviewTimer(false)
                          setTimerStart(Date.now())
                        }
                      }}
                      style={[styles.outlineBtn, { borderColor: colors.rule, backgroundColor: colors.surface }]}
                    >
                      <Timer size={16} color={colors.rust} />
                      <Text style={[styles.outlineBtnText, { color: colors.ink, fontFamily: fonts.body }]}>
                        {timerStart
                          ? `Finish & review · ${new Date(seconds * 1000).toISOString().slice(11, 19)}`
                          : reviewTimer
                            ? 'Restart timer'
                            : 'Start ride timer'}
                      </Text>
                    </TouchableOpacity>
                    {!!timerStart && (
                      <Text style={[styles.hintText, { color: colors.dim, fontFamily: fonts.body }]}>
                        Keep this form open. Closing it discards the timer.
                      </Text>
                    )}
                  </>
                )}

                <View style={styles.field}>
                  <Text style={[styles.label, { color: colors.dim, fontFamily: fonts.body }]}>
                    Notes
                  </Text>
                  <TextInput
                    value={note}
                    onChangeText={setNote}
                    multiline
                    numberOfLines={3}
                    maxLength={4000}
                    placeholder="Optional notes…"
                    placeholderTextColor={colors.dim}
                    style={[
                      styles.standaloneInput,
                      styles.textArea,
                      { backgroundColor: colors.surface, borderColor: colors.rule, color: colors.ink, fontFamily: fonts.body },
                    ]}
                  />
                </View>

                {(modal.kind === 'log-stop' || modal.kind === 'log-ride') && !isDemo && (
                  <TouchableOpacity
                    disabled={busy}
                    onPress={pickMedia}
                    style={[styles.outlineBtn, { borderColor: colors.rule, backgroundColor: colors.surface }]}
                  >
                    <Camera size={16} color={colors.rust} />
                    <Text style={[styles.outlineBtnText, { color: colors.ink, fontFamily: fonts.body }]}>
                      {pickedAssets.length > 0
                        ? `${pickedAssets.length} media file(s) attached`
                        : 'Attach media'}
                    </Text>
                  </TouchableOpacity>
                )}

                <TouchableOpacity
                  disabled={busy || !!timerStart}
                  onPress={handleSave}
                  style={[
                    styles.primaryBtn,
                    { backgroundColor: colors.rust, opacity: busy || timerStart ? 0.6 : 1 },
                  ]}
                >
                  {busy ? (
                    <ActivityIndicator color="#ffffff" />
                  ) : (
                    <Text style={[styles.primaryBtnText, { fontFamily: fonts.body }]}>
                      Save
                    </Text>
                  )}
                </TouchableOpacity>
              </View>
            )}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
      {viewingPhoto !== null && photoURLs.length > 0 && (
        <View style={styles.viewerBackdrop} accessibilityViewIsModal>
          <View style={[styles.viewerHeader, { paddingTop: insets.top + 8 }]}>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Close photo viewer"
              onPress={closePhotoViewer}
              style={styles.viewerClose}
            >
              <X size={23} color="#ffffff" />
            </TouchableOpacity>
          </View>
          <FlatList
            key={pageWidth}
            style={styles.viewerList}
            data={photoURLs}
            horizontal
            pagingEnabled
            initialScrollIndex={viewingPhoto ?? 0}
            getItemLayout={(_, index) => ({ length: pageWidth, offset: pageWidth * index, index })}
            onMomentumScrollEnd={(event) => {
              if (!closingViewer.current && viewingPhoto !== null) {
                setViewingPhoto(Math.round(event.nativeEvent.contentOffset.x / pageWidth))
              }
            }}
            keyExtractor={(_, index) => String(index)}
            showsHorizontalScrollIndicator={false}
            renderItem={({ item: photo, index }) => (
              <View style={[styles.viewerPage, { width: pageWidth }]}>
                {isMediaProcessing(photo?.processingStatus) ? (
                  <Text style={{ color: '#fff' }}>Processing video…</Text>
                ) : photo?.processingStatus === 'failed' ? (
                  <Text style={{ color: '#fff', textAlign: 'center', padding: 24 }}>
                    {photo.processingError || 'Video processing failed'}
                  </Text>
                ) : photo?.kind === 'video' ? (
                  <>
                    {photo.poster && Platform.OS !== 'web' && (
                      <Image
                        source={{ uri: photo.poster }}
                        resizeMode="contain"
                        style={[StyleSheet.absoluteFill, { opacity: 0.5 }]}
                      />
                    )}
                    <MediaVideo url={photo.full} poster={photo.poster} active={index === viewingPhoto} />
                  </>
                ) : photo ? (
                  <Image
                    source={{ uri: photo.full }}
                    resizeMode="contain"
                    style={styles.viewerImage}
                    onError={() => setPhotoURLs((current) => current.map((value, i) =>
                      i === index && value === photo ? null : value
                    ))}
                  />
                ) : <Text style={{ color: '#fff' }}>Media unavailable</Text>}
              </View>
            )}
          />
          <Text style={styles.viewerCount}>{(viewingPhoto ?? 0) + 1} / {photoURLs.length}</Text>
        </View>
      )}
    </Modal>
  )
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(0,0,0,0.45)',
  },
  sheet: {
    maxHeight: '88%',
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    borderWidth: 1,
    borderBottomWidth: 0,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderBottomWidth: 1,
  },
  title: {
    flex: 1,
    fontSize: 22,
    fontWeight: '600',
    letterSpacing: -0.6,
    marginRight: 12,
  },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: {
    padding: 18,
    paddingBottom: 36,
  },
  sectionGap: {
    gap: 14,
  },
  gallerySection: { gap: 9 },
  galleryRow: { gap: 9, paddingVertical: 2 },
  photoThumbWrap: { position: 'relative' },
  photoThumb: { width: 82, height: 82, borderRadius: 10, borderWidth: 1, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  photoThumbImage: { width: '100%', height: '100%' },
  photoDeleteBadge: {
    position: 'absolute',
    top: 4,
    right: 4,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: 'rgba(0,0,0,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  viewerBackdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.96)', zIndex: 10 },
  viewerHeader: { paddingBottom: 8, flexDirection: 'row', justifyContent: 'flex-end', paddingHorizontal: 20 },
  viewerList: { flex: 1 },
  viewerPage: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  videoBadge: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 6, paddingVertical: 3, borderRadius: 10, backgroundColor: 'rgba(0,0,0,0.6)' },
  videoBadgeText: { color: '#ffffff', fontSize: 11, fontWeight: '600' },
  viewerImage: { width: '100%', height: '78%' },
  viewerClose: { width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(255,255,255,0.15)', alignItems: 'center', justifyContent: 'center' },
  viewerCount: { position: 'absolute', bottom: 38, alignSelf: 'center', color: '#ffffff', fontSize: 14, fontWeight: '600' },
  errorBox: {
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
    marginBottom: 14,
  },
  errorText: {
    fontSize: 13,
    fontWeight: '600',
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  kindPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
  },
  kindText: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1,
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  metaText: {
    fontSize: 14,
  },
  noteBox: {
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
  },
  noteText: {
    fontSize: 14,
    lineHeight: 20,
  },
  confirmText: {
    fontSize: 15,
    lineHeight: 22,
    fontWeight: '600',
  },
  field: {
    gap: 6,
  },
  rowFields: {
    flexDirection: 'row',
    gap: 12,
  },
  halfField: {
    flex: 1,
  },
  label: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.4,
  },
  inputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    height: 44,
  },
  input: {
    flex: 1,
    fontSize: 15,
  },
  standaloneInput: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    height: 44,
    fontSize: 15,
  },
  textArea: {
    height: 88,
    paddingTop: 10,
    textAlignVertical: 'top',
  },
  suggestions: {
    borderWidth: 1,
    borderRadius: 10,
    overflow: 'hidden',
  },
  suggestionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  suggestionText: {
    flex: 1,
    fontSize: 14,
  },
  dayPills: {
    gap: 8,
  },
  dayPill: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
  },
  dayPillText: {
    fontSize: 13,
    fontWeight: '600',
  },
  hintText: {
    fontSize: 12,
  },
  primaryBtn: {
    height: 48,
    borderRadius: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  primaryBtnText: {
    color: '#ffffff',
    fontSize: 15,
    fontWeight: '700',
  },
  outlineBtn: {
    height: 46,
    borderRadius: 10,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  outlineBtnText: {
    fontSize: 14,
    fontWeight: '700',
  },
  dangerBtn: {
    height: 46,
    borderRadius: 10,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  dangerBtnText: {
    fontSize: 14,
    fontWeight: '700',
  },
})
