import type { Metadata } from 'next'

import { generatePageMetadata } from '@/utilities/generatePageMetadata'
import { headers as getHeaders } from 'next/headers'
import configPromise from '@payload-config'
import { AccountForm } from '@/components/forms/AccountForm'
import { getPayload } from 'payload'
import { redirect } from 'next/navigation'
import { skipDockerStaticGeneration } from '@/utilities/skipDockerStaticGeneration'

export default async function AccountPage() {
  await skipDockerStaticGeneration()

  const headers = await getHeaders()
  const payload = await getPayload({ config: configPromise })
  const { user } = await payload.auth({ headers })

  if (!user) {
    redirect(
      `/login?warning=${encodeURIComponent('Please login to access your account settings.')}`,
    )
  }

  return (
    <div className="border border-[hsl(var(--block-border))] p-8 rounded-lg bg-[hsl(var(--block-surface))] text-[hsl(var(--block-surface-foreground))]">
      <h1 className="text-3xl font-medium mb-8">Account settings</h1>
      <AccountForm />
    </div>
  )
}

export async function generateMetadata(): Promise<Metadata> {
  return generatePageMetadata({
    description: 'Create an account or log in to your existing account.',
    path: '/account',
    title: 'Account',
  })
}
