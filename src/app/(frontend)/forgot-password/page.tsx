import type { Metadata } from 'next'

import { generatePageMetadata } from '@/utilities/generatePageMetadata'
import React from 'react'

import { ForgotPasswordForm } from '@/components/forms/ForgotPasswordForm'

export default async function ForgotPasswordPage() {
  return (
    <div className="container py-16">
      <ForgotPasswordForm />
    </div>
  )
}

export async function generateMetadata(): Promise<Metadata> {
  return generatePageMetadata({
    description: 'Enter your email address to recover your password.',
    path: '/forgot-password',
    title: 'Forgot Password',
  })
}
