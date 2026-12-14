'use client'

import type { UIFieldClientComponent } from 'payload'

import { Button, useBulkUpload, useForm, useModal } from '@payloadcms/ui'
import React from 'react'
import { toast } from 'sonner'

type UploadedMediaForm = {
  doc?: {
    id?: number | string
    filename?: string | null
  }
}

const getSiblingDownloadsPath = (fieldPath?: string): string => {
  const pathSegments = fieldPath?.split('.').filter(Boolean) || []

  if (pathSegments.length === 0) {
    return 'downloads'
  }

  return [...pathSegments.slice(0, -1), 'downloads'].join('.')
}

const titleFromFilename = (filename?: string | null) => {
  if (!filename) return undefined

  return filename
    .replace(/\.[^/.]+$/, '')
    .replace(/[-_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

const buildDownloadRow = (mediaID: number | string, filename?: string | null) => {
  const title = titleFromFilename(filename)

  return {
    description: {
      initialValue: undefined,
      passesCondition: true,
      valid: true,
      value: undefined,
    },
    downloadType: {
      initialValue: 'media',
      passesCondition: true,
      valid: true,
      value: 'media',
    },
    externalUrl: {
      initialValue: undefined,
      passesCondition: false,
      valid: true,
      value: undefined,
    },
    linkLabel: {
      initialValue: 'Download',
      passesCondition: true,
      valid: true,
      value: 'Download',
    },
    mediaFile: {
      initialValue: String(mediaID),
      passesCondition: true,
      valid: true,
      value: String(mediaID),
    },
    openInNewTab: {
      initialValue: true,
      passesCondition: true,
      valid: true,
      value: true,
    },
    thumbnail: {
      initialValue: undefined,
      passesCondition: true,
      valid: true,
      value: undefined,
    },
    title: {
      initialValue: title,
      passesCondition: true,
      valid: true,
      value: title,
    },
  }
}

export const DownloadsBulkUploadField: UIFieldClientComponent = ({ path, schemaPath }) => {
  const { addFieldRow } = useForm()
  const { openModal } = useModal()
  const { drawerSlug, setCollectionSlug, setOnSuccess } = useBulkUpload()

  const downloadsPath = React.useMemo(() => getSiblingDownloadsPath(path), [path])
  const downloadsSchemaPath = React.useMemo(() => getSiblingDownloadsPath(schemaPath), [schemaPath])

  const openBulkUpload = React.useCallback(() => {
    setCollectionSlug('media')
    setOnSuccess((uploadedForms: UploadedMediaForm[], errorCount: number) => {
      const uploadedMedia = uploadedForms
        .map((uploadedForm) => uploadedForm.doc)
        .filter(
          (doc): doc is { id: number | string; filename?: string | null } =>
            typeof doc?.id === 'number' || typeof doc?.id === 'string',
        )

      uploadedMedia.forEach((media) => {
        addFieldRow({
          path: downloadsPath,
          schemaPath: downloadsSchemaPath,
          subFieldState: buildDownloadRow(media.id, media.filename),
        })
      })

      if (uploadedMedia.length > 0) {
        toast.success(
          `Added ${uploadedMedia.length} ${uploadedMedia.length === 1 ? 'download' : 'downloads'}.`,
        )
      }

      if (errorCount > 0) {
        toast.error(`${errorCount} ${errorCount === 1 ? 'upload failed' : 'uploads failed'}.`)
      }
    })
    openModal(drawerSlug)
  }, [
    addFieldRow,
    drawerSlug,
    downloadsPath,
    downloadsSchemaPath,
    openModal,
    setCollectionSlug,
    setOnSuccess,
  ])

  return (
    <div style={{ marginBottom: 'var(--base)' }}>
      <Button buttonStyle="secondary" onClick={openBulkUpload} size="small" type="button">
        Bulk add downloads
      </Button>
    </div>
  )
}

export default DownloadsBulkUploadField
