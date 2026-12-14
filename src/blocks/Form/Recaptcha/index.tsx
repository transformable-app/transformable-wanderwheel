'use client'

import Script from 'next/script'
import React from 'react'

import { Width } from '../Width'

export type RecaptchaField = {
  action?: string
  blockType: 'recaptcha'
  errorMessage?: string
  label?: string
  name: string
  required?: boolean
  scoreThreshold?: number
  width?: number
}

const siteKey = process.env.NEXT_PUBLIC_RECAPTCHA_SITE_KEY

export const Recaptcha: React.FC<RecaptchaField> = ({ action, width }) => {
  return (
    <Width width={width}>
      {siteKey && (
        <Script
          id={`recaptcha-v3-${action || 'payload_form_submit'}`}
          src={`https://www.google.com/recaptcha/api.js?render=${encodeURIComponent(siteKey)}`}
          strategy="afterInteractive"
        />
      )}
      {!siteKey && (
        <div className="mt-2 text-sm text-red-500">
          Missing <code>NEXT_PUBLIC_RECAPTCHA_SITE_KEY</code>.
        </div>
      )}
    </Width>
  )
}
