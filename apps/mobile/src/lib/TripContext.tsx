import React, { createContext, useCallback, useContext, useEffect, useState } from 'react'
import * as Linking from 'expo-linking'
import { api } from './api'
import { cities } from '@web/components/Journal/cities'
import type { TimelineItem } from '@/components/TimelineEntry'

export type TripDay = {
  id: string
  city: string
  region: string
  timeZone: string
  center: [number, number]
  date: string
}

const sampleDays: TripDay[] = cities.map(([city, region, tz, lng, lat], i) => ({
  id: `day-${i + 1}`,
  city,
  region,
  timeZone: `America/${tz}`,
  center: [lng, lat],
  date: `2026-06-${String(15 + i).padStart(2, '0')}`,
}))

const sampleTimeline: TimelineItem[] = [
  {
    id: 's1',
    name: 'The Loop',
    kind: 'stop',
    scheduledAt: '2026-06-16T15:00:00Z',
    status: 'logged',
    note: 'Coffee & morning check-in',
  },
  {
    id: 's2',
    name: 'Lakefront Trail North',
    kind: 'trail',
    scheduledAt: '2026-06-16T17:30:00Z',
    distanceM: 14806,
    status: 'planned',
  },
  {
    id: 's3',
    name: 'Jazz at Navy Pier',
    kind: 'event',
    scheduledAt: '2026-06-17T00:00:00Z',
    status: 'planned',
  },
]

type TripContextValue = {
  title: string
  origin: [number, number]
  days: TripDay[]
  dayIndex: number
  setDayIndex: (i: number) => void
  timeline: TimelineItem[]
  isDemo: boolean
  refresh: () => Promise<void>
}

const TripContext = createContext<TripContextValue>({
  title: 'Coast to Coast',
  origin: [-75.17, 39.95],
  days: sampleDays,
  dayIndex: 1,
  setDayIndex: () => {},
  timeline: sampleTimeline,
  isDemo: true,
  refresh: async () => {},
})

export function TripProvider({ children }: { children: React.ReactNode }) {
  const [title, setTitle] = useState('Coast to Coast')
  const [origin, setOrigin] = useState<[number, number]>([-75.17, 39.95])
  const [days, setDays] = useState<TripDay[]>(sampleDays)
  const [dayIndex, setDayIndex] = useState(1)
  const [timeline, setTimeline] = useState<TimelineItem[]>(sampleTimeline)
  const [isDemo, setIsDemo] = useState(true)

  const refresh = useCallback(async () => {
    try {
      const list = await api.trips(1)
      const first = list.docs[0]
      if (!first) return
      const full = await api.trip(first.id).read()
      setTitle(full.title)
      setOrigin(full.originPoint)
      setDays(full.days as TripDay[])
      const idx = Math.max(
        0,
        full.days.findIndex((d) => d.id === full.currentDayId),
      )
      setDayIndex(idx)
      const dayRes = await api.trip(first.id).day(full.days[idx].id)
      setTimeline(dayRes.timeline as TimelineItem[])
      setIsDemo(false)
    } catch {
      // Retain demo data when offline or unauthenticated.
    }
  }, [])

  useEffect(() => {
    void refresh()
  }, [refresh])

  useEffect(() => {
    const sub = Linking.addEventListener('url', () => {
      void refresh()
    })
    return () => sub.remove()
  }, [refresh])

  return (
    <TripContext.Provider
      value={{ title, origin, days, dayIndex, setDayIndex, timeline, isDemo, refresh }}
    >
      {children}
    </TripContext.Provider>
  )
}

export function useTrip() {
  return useContext(TripContext)
}
