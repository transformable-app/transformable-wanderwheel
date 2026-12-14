'use client'

import type { UIFieldClientComponent } from 'payload'

import { Button, useBulkUpload, useForm, useModal } from '@payloadcms/ui'
import React from 'react'
import { toast } from 'sonner'

type UploadedMediaForm = {
  doc?: {
    id?: number | string
  }
}

const getSiblingItemsPath = (fieldPath?: string): string => {
  const pathSegments = fieldPath?.split('.').filter(Boolean) || []

  if (pathSegments.length === 0) {
    return 'items'
  }

  return [...pathSegments.slice(0, -1), 'items'].join('.')
}

const buildMediaGridItemRow = (mediaID: number | string) => {
  return {
    behavior: {
      initialValue: 'none',
      passesCondition: true,
      valid: true,
      value: 'none',
    },
    caption: {
      initialValue: undefined,
      passesCondition: true,
      valid: true,
      value: undefined,
    },
    columns: {
      initialValue: '1',
      passesCondition: true,
      valid: true,
      value: '1',
    },
    media: {
      initialValue: String(mediaID),
      passesCondition: true,
      valid: true,
      value: String(mediaID),
    },
  }
}

export const MediaGridBulkUploadField: UIFieldClientComponent = ({ path, schemaPath }) => {
  const { addFieldRow } = useForm()
  const { openModal } = useModal()
  const { drawerSlug, setCollectionSlug, setOnSuccess } = useBulkUpload()

  const itemsPath = React.useMemo(() => getSiblingItemsPath(path), [path])
  const itemsSchemaPath = React.useMemo(() => getSiblingItemsPath(schemaPath), [schemaPath])

  const openBulkUpload = React.useCallback(() => {
    setCollectionSlug('media')
    setOnSuccess((uploadedForms: UploadedMediaForm[], errorCount: number) => {
      const uploadedMediaIDs = uploadedForms
        .map((uploadedForm) => uploadedForm.doc?.id)
        .filter((id): id is number | string => typeof id === 'number' || typeof id === 'string')

      uploadedMediaIDs.forEach((mediaID) => {
        addFieldRow({
          path: itemsPath,
          schemaPath: itemsSchemaPath,
          subFieldState: buildMediaGridItemRow(mediaID),
        })
      })

      if (uploadedMediaIDs.length > 0) {
        toast.success(
          `Added ${uploadedMediaIDs.length} ${
            uploadedMediaIDs.length === 1 ? 'item' : 'items'
          } to the media grid.`,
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
    itemsPath,
    itemsSchemaPath,
    openModal,
    setCollectionSlug,
    setOnSuccess,
  ])

  return (
    <div style={{ marginBottom: 'var(--base)' }}>
      <Button buttonStyle="secondary" onClick={openBulkUpload} size="small" type="button">
        Bulk add media
      </Button>
    </div>
  )
}

export default MediaGridBulkUploadField
