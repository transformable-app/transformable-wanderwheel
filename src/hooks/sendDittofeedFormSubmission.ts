import type { CollectionAfterChangeHook } from 'payload'

import type { Form, FormSubmission } from '@/payload-types'
import {
  createDittofeedMessageId,
  type DittofeedBatchEvent,
  sendDittofeedBatch,
} from '@/utilities/dittofeed'

type SubmissionValue = {
  field?: unknown
  value?: unknown
}

type DittofeedFormSettings = {
  emailField?: string | null
  enabled?: boolean | null
  eventName?: string | null
  excludeFields?: string | null
  includeAllFieldsAsProperties?: boolean | null
  nameField?: string | null
  propertyFields?: { field?: string | null; id?: string | null }[] | null
  userIdField?: string | null
}

type FormWithDittofeedSettings = Form & {
  dittofeed?: DittofeedFormSettings | null
}

const DEFAULT_EXCLUDED_FIELDS = ['recaptcha', 'g-recaptcha-response', 'recaptchaToken']

const getFieldValueMap = (submissionData: FormSubmission['submissionData']) => {
  const values = new Map<string, unknown>()

  if (!Array.isArray(submissionData)) return values

  for (const item of submissionData as SubmissionValue[]) {
    if (typeof item?.field === 'string' && item.field.length > 0) {
      values.set(item.field, item.value)
    }
  }

  return values
}

const getStringValue = (value: unknown): string | undefined => {
  if (typeof value === 'string') return value.trim() || undefined
  if (typeof value === 'number' || typeof value === 'boolean') return String(value)
  return undefined
}

const parseExcludedFields = (value?: string | null): Set<string> => {
  const configured = value
    ?.split(',')
    .map((item) => item.trim())
    .filter(Boolean)

  return new Set([...(configured || []), ...DEFAULT_EXCLUDED_FIELDS])
}

const pickProperties = ({
  fieldValues,
  settings,
}: {
  fieldValues: Map<string, unknown>
  settings: DittofeedFormSettings
}): Record<string, unknown> => {
  const excludedFields = parseExcludedFields(settings.excludeFields)
  const properties: Record<string, unknown> = {}

  if (settings.includeAllFieldsAsProperties) {
    for (const [field, value] of fieldValues.entries()) {
      if (!excludedFields.has(field)) {
        properties[field] = value
      }
    }

    return properties
  }

  for (const item of settings.propertyFields || []) {
    if (!item?.field || excludedFields.has(item.field)) continue
    properties[item.field] = fieldValues.get(item.field)
  }

  return properties
}

export const sendDittofeedFormSubmission: CollectionAfterChangeHook<FormSubmission> = async ({
  doc,
  req,
}) => {
  try {
    const form =
      doc.form && typeof doc.form === 'object'
        ? (doc.form as FormWithDittofeedSettings)
        : await req.payload.findByID({
            collection: 'forms',
            depth: 0,
            id: doc.form,
            req,
          })

    const settings = (form as FormWithDittofeedSettings)?.dittofeed

    if (!settings?.enabled) {
      return doc
    }

    const fieldValues = getFieldValueMap(doc.submissionData)
    const userId =
      getStringValue(settings.userIdField ? fieldValues.get(settings.userIdField) : undefined) ||
      getStringValue(settings.emailField ? fieldValues.get(settings.emailField) : undefined)
    const email = getStringValue(settings.emailField ? fieldValues.get(settings.emailField) : undefined)
    const name = getStringValue(settings.nameField ? fieldValues.get(settings.nameField) : undefined)

    const eventName = settings.eventName?.trim() || 'Form Submitted'
    const traits: Record<string, unknown> = {
      ...(email ? { email } : {}),
      ...(name ? { name } : {}),
    }
    const formTitle = typeof form.title === 'string' ? form.title : undefined
    const properties = {
      formId: form.id,
      ...(formTitle ? { formTitle } : {}),
      submissionId: doc.id,
      ...pickProperties({ fieldValues, settings }),
    }

    const batch: DittofeedBatchEvent[] = []

    if (userId && Object.keys(traits).length > 0) {
      batch.push({
        messageId: createDittofeedMessageId(),
        traits,
        type: 'identify',
        userId,
      })
    }

    batch.push({
      event: eventName,
      messageId: createDittofeedMessageId(),
      properties,
      type: 'track',
      ...(userId ? { userId } : {}),
    })

    await sendDittofeedBatch(batch)
  } catch (error) {
    console.warn('Dittofeed form submission tracking failed.', error)
  }

  return doc
}
