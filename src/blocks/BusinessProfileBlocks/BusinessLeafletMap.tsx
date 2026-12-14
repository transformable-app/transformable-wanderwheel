'use client'

import { useEffect, useRef } from 'react'

type Props = {
  address?: string
  latitude?: number
  longitude?: number
  name?: string
}

const LEAFLET_VERSION = '1.9.4'
const LEAFLET_CSS_ID = 'leaflet-cdn-css'
const LEAFLET_SCRIPT_ID = 'leaflet-cdn-js'
const LEAFLET_CSS_HREF = `https://unpkg.com/leaflet@${LEAFLET_VERSION}/dist/leaflet.css`
const LEAFLET_JS_SRC = `https://unpkg.com/leaflet@${LEAFLET_VERSION}/dist/leaflet.js`

type LeafletGlobal = {
  icon: (options: Record<string, unknown>) => LeafletIcon
  map: (element: HTMLElement, options?: Record<string, unknown>) => LeafletMap
  marker: (coords: [number, number], options?: Record<string, unknown>) => LeafletLayer
  tileLayer: (url: string, options?: Record<string, unknown>) => LeafletLayer
}

type LeafletMap = {
  remove: () => void
  setView: (coords: [number, number], zoom: number) => LeafletMap
}

type LeafletLayer = {
  addTo: (map: LeafletMap) => LeafletLayer
}

type LeafletIcon = unknown

declare global {
  interface Window {
    L?: LeafletGlobal
  }
}

const ensureLeafletCss = () => {
  if (document.getElementById(LEAFLET_CSS_ID)) return

  const link = document.createElement('link')
  link.id = LEAFLET_CSS_ID
  link.rel = 'stylesheet'
  link.href = LEAFLET_CSS_HREF
  document.head.appendChild(link)
}

const ensureLeafletScript = async (): Promise<void> => {
  if (window.L) return

  const existingScript = document.getElementById(LEAFLET_SCRIPT_ID) as HTMLScriptElement | null
  if (existingScript) {
    await new Promise<void>((resolve, reject) => {
      existingScript.addEventListener('load', () => resolve(), { once: true })
      existingScript.addEventListener('error', () => reject(new Error('Unable to load Leaflet script')), {
        once: true,
      })
    })
    return
  }

  await new Promise<void>((resolve, reject) => {
    const script = document.createElement('script')
    script.id = LEAFLET_SCRIPT_ID
    script.src = LEAFLET_JS_SRC
    script.async = true
    script.onload = () => resolve()
    script.onerror = () => reject(new Error('Unable to load Leaflet script'))
    document.body.appendChild(script)
  })
}

export const BusinessLeafletMap: React.FC<Props> = ({ address, latitude, longitude, name }) => {
  const mapRef = useRef<HTMLDivElement | null>(null)
  const hasCoordinates = Number.isFinite(latitude) && Number.isFinite(longitude)

  useEffect(() => {
    if (!hasCoordinates || !mapRef.current) return

    let disposed = false
    let mapInstance: LeafletMap | null = null

    const initializeMap = async () => {
      ensureLeafletCss()
      await ensureLeafletScript()
      if (disposed || !mapRef.current || !window.L) return

      const lat = Number(latitude)
      const lng = Number(longitude)
      const map = window.L
        .map(mapRef.current, {
          scrollWheelZoom: false,
        })
        .setView([lat, lng], 15)

      window.L
        .tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
          attribution: '&copy; OpenStreetMap contributors',
          maxZoom: 19,
        })
        .addTo(map)

      const icon = window.L.icon({
        iconAnchor: [12, 41],
        iconRetinaUrl: `https://unpkg.com/leaflet@${LEAFLET_VERSION}/dist/images/marker-icon-2x.png`,
        iconSize: [25, 41],
        iconUrl: `https://unpkg.com/leaflet@${LEAFLET_VERSION}/dist/images/marker-icon.png`,
        popupAnchor: [1, -34],
        shadowSize: [41, 41],
        shadowUrl: `https://unpkg.com/leaflet@${LEAFLET_VERSION}/dist/images/marker-shadow.png`,
      })

      window.L.marker([lat, lng], { icon }).addTo(map)
      mapInstance = map
    }

    initializeMap().catch(() => {
      // Keep the rest of the block usable if the Leaflet CDN is unavailable.
    })

    return () => {
      disposed = true
      if (mapInstance) mapInstance.remove()
    }
  }, [hasCoordinates, latitude, longitude])

  if (!hasCoordinates) return null

  return (
    <div
      aria-label={name ? `${name} map` : address ? `${address} map` : 'Business location map'}
      className="h-full min-h-[320px] w-full"
      ref={mapRef}
    />
  )
}
