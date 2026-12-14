import type { Metadata } from 'next'

import { RenderParams } from '@/components/RenderParams'
import { generatePageMetadata } from '@/utilities/generatePageMetadata'
import React from 'react'

import { headers as getHeaders } from 'next/headers'
import configPromise from '@payload-config'
import { getPayload } from 'payload'
import { LoginForm } from '@/components/forms/LoginForm'
import { redirect } from 'next/navigation'
import { skipDockerStaticGeneration } from '@/utilities/skipDockerStaticGeneration'

export default async function Login() {
  await skipDockerStaticGeneration()

  const headers = await getHeaders()
  const payload = await getPayload({ config: configPromise })
  const { user } = await payload.auth({ headers })

  if (user) {
    redirect(`/account?warning=${encodeURIComponent('You are already logged in.')}`)
  }

  return (
    <div className="container">
      <div className="max-w-xl mx-auto my-12">
        <RenderParams />

        <h1 className="mb-4 text-[1.8rem]">Log in</h1>
        <LoginForm />
      </div>
    </div>
  )
}

export async function generateMetadata(): Promise<Metadata> {
  return generatePageMetadata({
    description: 'Login or create an account to get started.',
    path: '/login',
    title: 'Login',
  })
}
