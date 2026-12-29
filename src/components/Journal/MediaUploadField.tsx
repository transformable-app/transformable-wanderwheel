'use client'

import { useEffect, useId, useRef, useState } from 'react'
import { UploadCloud, X } from 'lucide-react'
import { customerUploadError, isVideoUpload } from '@/lib/wanderwheel/mediaLimits'

function readVideoDuration(file: File): Promise<number | null> {
  if (!isVideoUpload(file.type, file.name) || typeof URL.createObjectURL !== 'function')
    return Promise.resolve(null)
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file)
    const video = document.createElement('video')
    const finish = (seconds: number | null) => {
      clearTimeout(timer)
      video.onloadedmetadata = video.onerror = null
      video.removeAttribute('src')
      URL.revokeObjectURL(url)
      resolve(seconds)
    }
    // Browsers that cannot read the file leave validation to the server.
    const timer = setTimeout(() => finish(null), 3000)
    video.preload = 'metadata'
    video.onloadedmetadata = () => finish(Number.isFinite(video.duration) ? video.duration : null)
    video.onerror = () => finish(null)
    video.src = url
  })
}

export function MediaUploadField({
  value,
  onChange,
  disabled = false,
  label = 'Photos and videos',
  onUpgrade,
}: {
  value: File[]
  onChange: (files: File[]) => void
  disabled?: boolean
  label?: string
  /** When set, uploads are locked and selecting the field calls this instead. */
  onUpgrade?: () => void
}) {
  const id = useId()
  const [dragging, setDragging] = useState(false)
  const [problem, setProblem] = useState('')
  const latest = useRef(value)
  useEffect(() => {
    latest.current = value
  }, [value])

  const addFiles = async (files: File[]) => {
    const errors = await Promise.all(
      files.map(async (file) => {
        const details = { size: file.size, mimeType: file.type, name: file.name }
        return (
          customerUploadError(details) ??
          customerUploadError({ ...details, durationSeconds: await readVideoDuration(file) })
        )
      }),
    )
    const rejected = errors.findIndex(Boolean)
    setProblem(rejected < 0 ? '' : `${files[rejected].name}: ${errors[rejected]}`)
    const accepted = files.filter((_, index) => !errors[index])
    if (accepted.length) onChange([...latest.current, ...accepted].slice(0, 20))
  }

  if (onUpgrade)
    return (
      <div className="journal-upload-field">
        <span className="journal-upload-label">{label}</span>
        <button
          type="button"
          className="journal-upload-drop is-locked"
          disabled={disabled}
          onClick={onUpgrade}
          onDragOver={(event) => event.preventDefault()}
          onDrop={(event) => {
            event.preventDefault()
            if (!disabled) onUpgrade()
          }}
        >
          <UploadCloud aria-hidden size={24} />
          <span>Photos and videos are a Pro feature</span>
          <small>Upgrade to Pro to attach media to stops and rides</small>
        </button>
      </div>
    )

  return (
    <div className="journal-upload-field">
      <label className="journal-upload-label" htmlFor={id}>{label}</label>
      <div
        className={`journal-upload-drop${dragging ? ' is-dragging' : ''}`}
        onDragOver={(event) => {
          event.preventDefault()
          if (!disabled) setDragging(true)
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(event) => {
          event.preventDefault()
          setDragging(false)
          if (!disabled) void addFiles(Array.from(event.dataTransfer.files))
        }}
      >
        <UploadCloud aria-hidden size={24} />
        <span>Drag &amp; drop photos or videos here, or <u>browse</u></span>
        <small>Photos up to 15MB · MP4 or MOV up to 60 seconds and 100MB</small>
        <input
          id={id}
          type="file"
          accept="image/*,video/mp4,video/quicktime,.mov,.m4v"
          multiple
          disabled={disabled}
          onChange={(event) => {
            void addFiles(Array.from(event.currentTarget.files ?? []))
            event.currentTarget.value = ''
          }}
          aria-label={label}
        />
      </div>
      {problem && (
        <p className="journal-upload-error" role="alert">
          {problem}
        </p>
      )}
      {value.length > 0 && (
        <ul className="journal-upload-list" aria-live="polite">
          {value.map((file, index) => (
            <li key={`${file.name}-${index}`}>
              <span>{file.name} ({(file.size / 1024 / 1024).toFixed(1)} MB)</span>
              <button
                type="button"
                aria-label={`Remove ${file.name}`}
                disabled={disabled}
                onClick={() => onChange(value.filter((_, itemIndex) => itemIndex !== index))}
              >
                <X size={16} aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
