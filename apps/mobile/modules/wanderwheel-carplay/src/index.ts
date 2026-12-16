import { Platform } from 'react-native'
import { requireOptionalNativeModule, EventEmitter } from 'expo-modules-core'

export type CarPlayStopSnapshot = {
  id: string
  name: string
  kind: string
  status: string
  timeLabel?: string
  note?: string
  revision?: number
  lat?: number
  lng?: number
}

export type CarPlayDaySnapshot = {
  id: string
  city: string
  region: string
  date: string
  label?: string
}

export type CarPlayTripSnapshot = {
  id: string
  title: string
  status: string
}

export type CarPlayPitStopSnapshot = {
  id: string
  name: string
  subtitle?: string
  category: 'fuel' | 'camp' | 'utility' | 'food'
  lat: number
  lng: number
}

export type CarPlaySnapshot = {
  isSignedIn: boolean
  isDemo: boolean
  isOffline: boolean
  canEdit: boolean
  tripTitle: string
  dayIndex: number
  dayTitle: string
  weatherSummary?: string
  sharingLocation: boolean
  preferredNavApp: 'apple_maps' | 'google_maps' | 'waze'
  stops: CarPlayStopSnapshot[]
  days: CarPlayDaySnapshot[]
  trips: CarPlayTripSnapshot[]
  pitStops: CarPlayPitStopSnapshot[]
}

export type AppleMusicTrack = {
  title: string
  artist?: string
  album?: string
  source: 'apple_music'
}

type CarPlayEvents = {
  onCarPlayCheckIn: (event: { stopId: string; revision: number }) => void
  onCarPlayPlayBriefing: () => void
  onCarPlayToggleLiveShare: () => void
  onCarPlaySelectDay: (event: { index: number }) => void
  onCarPlaySelectTrip: (event: { tripId: string }) => void
  onCarPlayRequestPitStops: (event: { category: 'fuel' | 'camp' | 'utility' | 'food' }) => void
  onCarPlayAddPitStop: (event: { pitStopId: string }) => void
}

const NativeCarPlay =
  Platform.OS === 'ios' ? requireOptionalNativeModule('WanderwheelCarPlay') : null

const emitter = NativeCarPlay ? new EventEmitter<CarPlayEvents>(NativeCarPlay) : null

export function isCarPlayAvailable(): boolean {
  return Boolean(NativeCarPlay)
}

export function updateCarPlaySnapshot(snapshot: CarPlaySnapshot): void {
  NativeCarPlay?.setSnapshot?.(snapshot)
}

export function speakCarPlayBriefing(text: string): void {
  NativeCarPlay?.speakBriefing?.(text)
}

export function stopCarPlayBriefing(): void {
  NativeCarPlay?.stopSpeaking?.()
}

export function navigateToCoordinate(
  lat: number,
  lng: number,
  name: string,
  navApp: 'apple_maps' | 'google_maps' | 'waze' = 'apple_maps',
): void {
  NativeCarPlay?.navigateTo?.(lat, lng, name, navApp)
}

export async function getAppleMusicNowPlaying(): Promise<AppleMusicTrack | null> {
  if (!NativeCarPlay?.getAppleMusicNowPlaying) return null
  return NativeCarPlay.getAppleMusicNowPlaying()
}

export function addCarPlayListener<K extends keyof CarPlayEvents>(
  eventName: K,
  listener: CarPlayEvents[K],
): { remove: () => void } {
  if (!emitter) {
    return { remove: () => {} }
  }
  return emitter.addListener(eventName, listener)
}
