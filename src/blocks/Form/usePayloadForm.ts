'use client'

import type { Form } from '@/payload-types'
import { getClientSideURL } from '@/utilities/getURL'
import { useRouter } from 'next/navigation'
import { useCallback, useState } from 'react'
import { useForm } from 'react-hook-form'

export type SupportedFormField = NonNullable<Form['fields']>[number]
type RecaptchaField = Extract<SupportedFormField, { blockType: 'recaptcha' }>
type FormValues = Record<string, string | number | boolean | undefined>

export function usePayloadForm(form: Form | string | null | undefined) {
  const resolvedForm = form && typeof form === 'object' ? form : undefined
  const formFields = resolvedForm?.fields ?? []

  const defaultValues = formFields.reduce<FormValues>((acc, field) => {
    if ('name' in field && typeof field.name === 'string') {
      acc[field.name] =
        'defaultValue' in field &&
        (typeof field.defaultValue === 'string' ||
          typeof field.defaultValue === 'number' ||
          typeof field.defaultValue === 'boolean')
          ? field.defaultValue
          : undefined
    }
    return acc
  }, {})

  const formMethods = useForm<FormValues>({
    defaultValues,
  })
  const [isLoading, setIsLoading] = useState(false)
  const [hasSubmitted, setHasSubmitted] = useState<boolean>()
  const [error, setError] = useState<{ message: string; status?: string } | undefined>()
  const router = useRouter()

  const recaptchaFields = formFields.filter(
    (field): field is RecaptchaField =>
      field.blockType === 'recaptcha' && typeof field.name === 'string',
  )

  const { id: formID, confirmationType, redirect } = resolvedForm ?? {}

  const onSubmit = useCallback(
    (data: FormValues) => {
      if (!formID) return
      const submitForm = async () => {
        setError(undefined)

        const dataToSend: Array<{ field: string; value: unknown }> = Object.entries(data).map(
          ([name, value]) => ({
            field: name,
            value,
          }),
        )

        // delay loading indicator by 1s
        const loadingTimerID = setTimeout(() => {
          setIsLoading(true)
        }, 1000)

        try {
          if (recaptchaFields.length > 0) {
            const siteKey = process.env.NEXT_PUBLIC_RECAPTCHA_SITE_KEY

            if (!siteKey) {
              throw new Error('Missing NEXT_PUBLIC_RECAPTCHA_SITE_KEY.')
            }

            const grecaptcha = window.grecaptcha

            if (!grecaptcha?.execute) {
              throw new Error('reCAPTCHA is unavailable.')
            }

            for (const field of recaptchaFields) {
              const action = field.action || 'payload_form_submit'
              const token = await new Promise<string>((resolve, reject) => {
                grecaptcha.ready(() => {
                  grecaptcha
                    .execute?.(siteKey, { action })
                    .then((value) => {
                      if (value) resolve(value)
                      else reject(new Error('reCAPTCHA token is empty.'))
                    })
                    .catch(reject)
                })
              })

              dataToSend.push({
                field: field.name,
                value: token,
              })
            }
          }

          const req = await fetch(`${getClientSideURL()}/api/form-submissions`, {
            body: JSON.stringify({
              form: formID,
              submissionData: dataToSend,
            }),
            headers: {
              'Content-Type': 'application/json',
            },
            method: 'POST',
          })

          const res = await req.json()

          if (req.status >= 400) {
            setIsLoading(false)

            setError({
              message: res.errors?.[0]?.message || 'Internal Server Error',
              status: res.status,
            })

            return
          }

          setIsLoading(false)
          setHasSubmitted(true)

          if (confirmationType === 'redirect' && redirect) {
            const { url } = redirect

            const redirectUrl = url

            if (redirectUrl) router.push(redirectUrl)
          }
        } catch (err) {
          console.warn(err)
          setIsLoading(false)
          setError({
            message: err instanceof Error ? err.message : 'Something went wrong.',
          })
        } finally {
          clearTimeout(loadingTimerID)
        }
      }

      void submitForm()
    },
    [router, formID, redirect, confirmationType, recaptchaFields],
  )

  return { error, formFields, formMethods, hasSubmitted, isLoading, onSubmit, resolvedForm }
}
