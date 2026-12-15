import React from 'react'

const ink = '#13272c'

function Bike({ runner }: { runner: boolean }) {
  const paint = runner ? '#61965a' : '#fffefa'
  const radius = runner ? 12 : 14
  const frame = runner
    ? 'M-23 0L-9 -20L-5 1H5L17 -21M-23 0L-5 1M-23 -21H-9M-23 -21V0'
    : 'M-23 0L-8 -21L-3 0ZM-8 -21L16 -23L-3 0'
  return (
    <g
      transform={`translate(0 ${-radius})`}
      fill="none"
      stroke={ink}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {[-23, 23].map((x) => (
        <g key={x} transform={`translate(${x} 0)`}>
          <circle r={radius - 1.8} strokeWidth={runner ? 5 : 3.5} />
          <circle r={radius - 4} stroke="#ded9bf" />
          <path className="rad-spokes" d="M-8 0H8M0 -8V8M-6 -6L6 6M-6 6L6 -6" stroke="#a4ada5" />
          <circle r={x < 0 ? 3 : 1.7} fill={ink} />
        </g>
      ))}
      <path d="M23 0L14 -29H9M-5 0L-10 -27" strokeWidth="3" />
      <path d={frame} strokeWidth="5" />
      <path d={frame} stroke={paint} strokeWidth="2.8" />
      <path d={runner ? 'M-4 -18L-2 -6' : 'M1 -9L10 -19'} strokeWidth="5" />
      <path d="M-16 -27H-6M9 -30H15" strokeWidth="4" />
      {runner ? (
        <path d="M-32 -21H-15" strokeWidth="5" />
      ) : (
        <g stroke="#101113">
          <path d="M-30 -20L-23 0L-16 -20" strokeWidth="1.6" />
          <path d="M-32 -20H-9" strokeWidth="3.5" />
        </g>
      )}
      <path d="M-31 -20h2" stroke="#ef6338" strokeWidth="2" />
      <circle cx="18" cy="-23" r="2.5" fill="#ffcf62" />
      <circle cx="-4" r="4" fill={ink} />
      <path d="M-4 0L0 5H4" strokeWidth="2" />
    </g>
  )
}

// Switch layers at the foot of the ramp so the van hides the bikes until they exit.
export function RadBikes({ foreground }: { foreground: boolean }) {
  return (
    <>
      {!foreground && (
        <g className="rad-ramp">
          <path d="M244 190L151 213L159 218L244 197Z" fill="#101113" />
          <path d="M155 214L241 193" stroke="#565759" strokeWidth="1.6" />
        </g>
      )}
      {[false, true].map((runner) => (
        <g key={String(runner)} className={runner ? 'rad-runner' : 'rad-mission'}>
          <g className={foreground ? 'rad-park' : 'rad-exit'}>
            {foreground && <ellipse rx="39" ry="3" fill={ink} opacity=".32" />}
            <Bike runner={runner} />
          </g>
        </g>
      ))}
    </>
  )
}
