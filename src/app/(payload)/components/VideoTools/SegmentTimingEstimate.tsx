'use client'

import { useFormFields } from '@payloadcms/ui'
import type { UIFieldClientComponent } from 'payload'

const estimateSpeechSeconds = (text: string) => {
  const words = text.trim().match(/\S+/g)?.length || 0
  const pauses = (text.match(/[,;:]/g)?.length || 0) * 0.12 + (text.match(/[.!?](?:\s|$)/g)?.length || 0) * 0.25
  return words ? words / 2.5 + pauses : 0
}

const formatSeconds = (seconds: number) => `${seconds.toFixed(1)}s`

export const SegmentTimingEstimate: UIFieldClientComponent = ({ path }) => {
  const values = useFormFields(([fields]) => {
    const prefix = path.replace(/\.timingEstimate$/, '')
    return {
      text: fields[`${prefix}.text`]?.value,
      start: fields[`${prefix}.startSeconds`]?.value,
      end: fields[`${prefix}.endSeconds`]?.value,
      spoken: fields[`${prefix}.spokenDurationSeconds`]?.value,
    }
  })
  const text = typeof values.text === 'string' ? values.text : ''
  const estimate = estimateSpeechSeconds(text)
  const allowed = Math.max(0, Number(values.end || 0) - Number(values.start || 0))
  const measured = Number(values.spoken)
  const isOver = estimate > allowed && allowed > 0

  return (
    <div role="status" style={{ borderLeft: `3px solid ${isOver ? 'var(--theme-error-500, #dc2626)' : 'var(--theme-elevation-300)'}`, margin: '8px 0 16px', padding: '4px 10px' }}>
      <strong>{isOver ? 'Estimated speech exceeds segment time' : 'Estimated speech time'}</strong>
      <span style={{ color: 'var(--theme-text-dim)', marginLeft: 8 }}>
        {formatSeconds(estimate)} estimated / {formatSeconds(allowed)} allowed
      </span>
      {Number.isFinite(measured) && measured > 0 && (
        <span style={{ color: measured > allowed ? 'var(--theme-error-500, #dc2626)' : 'var(--theme-text-dim)', display: 'block', fontSize: 12, marginTop: 3 }}>
          Generated audio: {formatSeconds(measured)}{measured > allowed ? ` — ${formatSeconds(measured - allowed)} over time` : ''}
        </span>
      )}
      <span style={{ color: 'var(--theme-text-dim)', display: 'block', fontSize: 12, marginTop: 3 }}>
        Estimate uses about 150 words per minute. Generated audio duration is measured after speech is created.
      </span>
      <span style={{ color: 'var(--theme-text-dim)', display: 'block', fontSize: 12, marginTop: 3 }}>
        Shorter speech is fine; assembly fills the remaining segment time with silence.
      </span>
    </div>
  )
}
