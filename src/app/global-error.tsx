'use client'

import * as Sentry from '@sentry/nextjs'
import { useEffect } from 'react'

type GlobalErrorProps = {
  error: Error & { digest?: string }
  reset: () => void
}

export default function GlobalError({ error, reset }: GlobalErrorProps) {
  useEffect(() => {
    Sentry.captureException(error)
  }, [error])

  return (
    <html lang="en">
      <body
        style={{
          alignItems: 'center',
          background: '#f8fafc',
          color: '#0f172a',
          display: 'flex',
          fontFamily:
            'Geist Sans, Geist, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
          justifyContent: 'center',
          margin: 0,
          minHeight: '100vh',
          padding: '24px',
        }}
      >
        <main
          style={{
            background: '#ffffff',
            border: '1px solid rgba(15, 23, 42, 0.08)',
            borderRadius: '16px',
            boxShadow: '0 18px 40px rgba(15, 23, 42, 0.08)',
            maxWidth: '560px',
            padding: '32px',
            width: '100%',
          }}
        >
          <p
            style={{
              color: '#475569',
              fontSize: '0.875rem',
              fontWeight: 600,
              letterSpacing: '0.08em',
              margin: '0 0 12px',
              textTransform: 'uppercase',
            }}
          >
            Application error
          </p>
          <h1 style={{ fontSize: '2rem', lineHeight: 1.1, margin: '0 0 12px' }}>
            Something went wrong
          </h1>
          <p style={{ color: '#334155', lineHeight: 1.6, margin: '0 0 24px' }}>
            An unexpected error occurred and has been reported. Please try the page again.
          </p>
          <button
            onClick={() => reset()}
            style={{
              background: '#0f172a',
              border: 0,
              borderRadius: '999px',
              color: '#ffffff',
              cursor: 'pointer',
              font: 'inherit',
              fontWeight: 600,
              padding: '12px 18px',
            }}
            type="button"
          >
            Try again
          </button>
        </main>
      </body>
    </html>
  )
}
