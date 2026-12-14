'use client'

import { useEffect, useState } from 'react'
import { Input } from '@/components/ui/input'
import type { PlaceMatch } from '@/lib/wanderwheel/schema'

export type PlaceValue = {
  name: string
  region: string
  longitude: number | null
  latitude: number | null
  timeZone: string
}

type Props = {
  label: string
  placeholder?: string
  value: PlaceValue
  onChange: (next: PlaceValue) => void
  search: (query: string, signal: AbortSignal) => Promise<PlaceMatch[]>
  includeRegion?: boolean
  includeTimeZone?: boolean
  defaultTimeZone?: string
  required?: boolean
  searchEnabled?: boolean
}

export function PlaceLookup({
  label,
  placeholder = 'Search city or ZIP code',
  value,
  onChange,
  search,
  includeRegion = false,
  includeTimeZone = false,
  defaultTimeZone = 'UTC',
  required = false,
  searchEnabled = true,
}: Props) {
  const [query, setQuery] = useState(
    value.name && value.region && includeRegion ? `${value.name}, ${value.region}` : value.name,
  )
  const [manual, setManual] = useState(false)
  const [matches, setMatches] = useState<PlaceMatch[]>([])
  const [status, setStatus] = useState('')
  const [searching, setSearching] = useState(false)

  const resolved =
    value.longitude !== null &&
    value.latitude !== null &&
    Number.isFinite(value.longitude) &&
    Number.isFinite(value.latitude)

  useEffect(() => {
    if (manual || resolved || !searchEnabled) {
      setMatches([])
      setStatus('')
      setSearching(false)
      return
    }
    const trimmed = query.trim()
    if (trimmed.length < 2) {
      setMatches([])
      setStatus('')
      setSearching(false)
      return
    }
    const controller = new AbortController()
    const timer = window.setTimeout(async () => {
      setSearching(true)
      setStatus('Searching places…')
      try {
        const results = await search(trimmed, controller.signal)
        if (controller.signal.aborted) return
        setMatches(results)
        setStatus(
          results.length
            ? 'Select a place to set coordinates automatically.'
            : 'No matching places found. Try another search or enter coordinates manually.',
        )
      } catch (err) {
        if (!controller.signal.aborted) {
          setMatches([])
          setStatus(
            err instanceof Error && err.message
              ? `${err.message} You can enter coordinates manually.`
              : 'Location search is unavailable. You can enter coordinates manually.',
          )
        }
      } finally {
        if (!controller.signal.aborted) setSearching(false)
      }
    }, 350)
    return () => {
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [manual, query, resolved, search, searchEnabled])

  function selectMatch(match: PlaceMatch) {
    const nextName = includeRegion ? match.name : `${match.name}, ${match.region}`
    setQuery(includeRegion ? `${match.name}, ${match.region}` : nextName)
    setMatches([])
    setStatus('')
    onChange({
      name: nextName.slice(0, 100),
      region: match.region,
      longitude: match.longitude,
      latitude: match.latitude,
      timeZone: match.timeZone || value.timeZone || defaultTimeZone,
    })
  }

  return (
    <div className="place-lookup">
      {!manual ? (
        <>
          <label>
            {label}
            <Input
              type="text"
              placeholder={placeholder}
              value={query}
              required={required}
              maxLength={100}
              autoComplete="off"
              onChange={(e) => {
                const nextQuery = e.target.value
                setQuery(nextQuery)
                onChange({
                  ...value,
                  name: nextQuery.trim(),
                  longitude: null,
                  latitude: null,
                })
              }}
            />
          </label>
          {resolved && (
            <p className="place-summary" role="status">
              <span>
                {value.latitude!.toFixed(4)}, {value.longitude!.toFixed(4)}
                {includeTimeZone && value.timeZone ? ` · ${value.timeZone}` : ''}
              </span>
              <button
                type="button"
                className="place-link"
                onClick={() => {
                  setQuery('')
                  setMatches([])
                  onChange({
                    name: '',
                    region: '',
                    longitude: null,
                    latitude: null,
                    timeZone: defaultTimeZone,
                  })
                }}
              >
                Clear
              </button>
            </p>
          )}
          {!resolved && (matches.length > 0 || status) && (
            <div className="place-suggestions" aria-busy={searching}>
              {matches.length > 0 && (
                <ul className="place-results">
                  {matches.slice(0, 8).map((match) => (
                    <li key={match.id}>
                      <button type="button" onClick={() => selectMatch(match)}>
                        <strong>
                          {match.name}, {match.region}
                        </strong>
                        <span>
                          {[match.admin2, match.countryCode, match.timeZone]
                            .filter(Boolean)
                            .join(' · ')}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              {status && (
                <p className="place-status" role="status">
                  {status}
                </p>
              )}
              {matches.length > 0 && (
                <small className="place-credit">
                  Search:{' '}
                  <a href="https://open-meteo.com/" target="_blank" rel="noreferrer">
                    Open-Meteo
                  </a>{' '}
                  /{' '}
                  <a href="https://www.geonames.org/" target="_blank" rel="noreferrer">
                    GeoNames
                  </a>
                </small>
              )}
            </div>
          )}
        </>
      ) : (
        <div className="place-manual">
          <label>
            {label}
            <Input
              type="text"
              required
              maxLength={100}
              value={value.name}
              onChange={(e) => {
                const next = e.target.value
                setQuery(
                  includeRegion && value.region ? `${next}, ${value.region}` : next,
                )
                onChange({ ...value, name: next })
              }}
            />
          </label>
          {includeRegion && (
            <label>
              State / region
              <Input
                type="text"
                required
                maxLength={100}
                value={value.region}
                onChange={(e) => {
                  const next = e.target.value
                  setQuery(value.name && next ? `${value.name}, ${next}` : value.name)
                  onChange({ ...value, region: next })
                }}
              />
            </label>
          )}
          <label>
            Longitude
            <Input
              type="number"
              required
              min={-180}
              max={180}
              step="any"
              value={value.longitude ?? ''}
              onChange={(e) => {
                const raw = e.target.value
                onChange({
                  ...value,
                  longitude: raw === '' ? null : Number(raw),
                })
              }}
            />
          </label>
          <label>
            Latitude
            <Input
              type="number"
              required
              min={-90}
              max={90}
              step="any"
              value={value.latitude ?? ''}
              onChange={(e) => {
                const raw = e.target.value
                onChange({
                  ...value,
                  latitude: raw === '' ? null : Number(raw),
                })
              }}
            />
          </label>
          {includeTimeZone && (
            <label>
              Time zone
              <Input
                type="text"
                required
                maxLength={80}
                value={value.timeZone}
                onChange={(e) => onChange({ ...value, timeZone: e.target.value })}
              />
            </label>
          )}
        </div>
      )}
      <button
        type="button"
        className="place-link"
        onClick={() => {
          setManual((m) => !m)
          setMatches([])
          setStatus('')
        }}
      >
        {manual ? 'Use place search instead' : 'Enter coordinates manually'}
      </button>
    </div>
  )
}
