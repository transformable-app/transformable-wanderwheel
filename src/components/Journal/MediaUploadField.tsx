'use client'

import { useId, useRef, useState } from 'react'
import { UploadCloud, X } from 'lucide-react'

export function MediaUploadField({
  value,
  onChange,
  disabled = false,
  label = 'Photos and videos',
}: {
  value: File[]
  onChange: (files: File[]) => void
  disabled?: boolean
  label?: string
}) {
  const id = useId()
  const input = useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = useState(false)
  const addFiles = (files: File[]) => {
    const remaining = Math.max(0, 20 - value.length)
    onChange([...value, ...files].slice(0, value.length + remaining))
  }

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
          if (!disabled) addFiles(Array.from(event.dataTransfer.files))
        }}
      >
        <UploadCloud aria-hidden size={24} />
        <span>Drag &amp; drop photos or videos here, or <u>browse</u></span>
        <small>Images and videos · Up to 20 files per entry</small>
        <input
          ref={input}
          id={id}
          type="file"
          accept="image/*,video/*"
          multiple
          disabled={disabled}
          onChange={(event) => {
            addFiles(Array.from(event.currentTarget.files ?? []))
            event.currentTarget.value = ''
          }}
          aria-label={label}
        />
      </div>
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
