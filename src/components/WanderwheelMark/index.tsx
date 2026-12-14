import React from 'react'

type WanderwheelMarkProps = {
  className?: string
  /** Fill for the round wheel disc. Defaults to brand rust; invert for dark backgrounds. */
  badge?: string
  /** Stroke for the winding route across the disc. */
  route?: string
  /** Fill for the sun at the route's destination. */
  accent?: string
}

/**
 * Wanderwheel brand mark: a round travel patch — an S-route with rounded
 * turns runs from an origin ring to a sun-orange destination on a rust disc.
 */
export function WanderwheelMark({
  className,
  badge = '#a83f21',
  route = '#fff7dc',
  accent = '#ef8039',
}: WanderwheelMarkProps) {
  return (
    <svg viewBox="0 0 40 40" fill="none" aria-hidden="true" className={className}>
      <circle cx="20" cy="20" r="19" fill={badge} />
      <path
        d="M14.6 28H25a4 4 0 0 0 0-8H15a4 4 0 0 1 0-8h10.4"
        stroke={route}
        strokeWidth="3.4"
        strokeLinecap="round"
      />
      <circle cx="11" cy="28" r="3.6" stroke={route} strokeWidth="3" />
      <circle cx="29" cy="12" r="3.6" fill={accent} />
    </svg>
  )
}

export default WanderwheelMark