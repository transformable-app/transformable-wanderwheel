import { useEffect, useState } from 'react'
import { IEM_WMS, NOAA_RADAR, supportsIEM } from '@/lib/wanderwheel/radar'

type Frame = { source: 'noaa' | 'iem'; time: number }

export function RadarLayer({ x, y, size, width = 540, height = 306 }: { x: number; y: number; size: number; width?: number; height?: number }) {
  const [frame, setFrame] = useState<Frame>()
  const [backup, setBackup] = useState(false)
  const [status, setStatus] = useState('Loading radar…')
  const lng = (x / size - 0.5) * 360
  const lat = (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / size))) * 180) / Math.PI
  const meters = (2 * Math.PI * 6378137) / size
  const left = (x - width / 2 - size / 2) * meters
  const top = (size / 2 - y + height / 2) * meters
  const bbox = [left, top - height * meters, left + width * meters, top].join(',')

  useEffect(() => {
    const controller = new AbortController()
    const timer = setTimeout(async () => {
      try {
        const response = await fetch(
          '/api/journal-radar?lng=' +
            lng.toFixed(4) +
            '&lat=' +
            lat.toFixed(4) +
            (backup ? '&source=iem' : ''),
          { signal: controller.signal },
        )
        if (!response.ok) throw new Error()
        setFrame(await response.json())
      } catch {
        if (!controller.signal.aborted) setStatus('Radar unavailable here')
      }
    }, 300)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [lng, lat, backup])

  const noaa = frame?.source === 'noaa'
  const url =
    frame &&
    (noaa ? NOAA_RADAR + '/exportImage' : IEM_WMS) +
      '?' +
      new URLSearchParams(
        noaa
          ? {
              bbox,
              bboxSR: '3857',
              imageSR: '3857',
              size: `${Math.round(width * 2)},${Math.round(height * 2)}`,
              format: 'png32',
              transparent: 'true',
              f: 'image',
              time: String(frame.time),
            }
          : {
              SERVICE: 'WMS',
              VERSION: '1.1.1',
              REQUEST: 'GetMap',
              LAYERS: 'nexrad-n0q-wmst',
              STYLES: '',
              SRS: 'EPSG:3857',
              BBOX: bbox,
              WIDTH: String(Math.round(width * 2)),
              HEIGHT: String(Math.round(height * 2)),
              FORMAT: 'image/png',
              TRANSPARENT: 'TRUE',
              TIME: new Date(frame.time).toISOString(),
            },
      )
  return (
    <g pointerEvents="none">
      {url && frame && (
        <image
          href={url}
          width={width}
          height={height}
          opacity="0.65"
          onLoad={() =>
            setStatus(
              (noaa ? 'NOAA' : 'Iowa State IEM') +
                ' · ' +
                new Date(frame.time).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }),
            )
          }
          onError={() => {
            if (noaa && supportsIEM(lng, lat)) setBackup(true)
            else setStatus('Radar unavailable here')
          }}
        />
      )}
      <rect y={height - 20} width="156" height="20" fill="white" opacity=".9" />
      <text x="6" y={height - 6} fontSize="12" fill="#172624">
        {status}
      </text>
    </g>
  )
}
