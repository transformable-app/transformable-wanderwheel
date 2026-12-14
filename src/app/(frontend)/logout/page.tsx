import type { Metadata } from 'next'

import { generatePageMetadata } from '@/utilities/generatePageMetadata'
import React from 'react'

import { LogoutPage } from './LogoutPage'

export default async function Logout() {
  return (
    <div className="container max-w-lg my-16">
      <LogoutPage />
    </div>
  )
}

export async function generateMetadata(): Promise<Metadata> {
  return generatePageMetadata({
    description: 'You have been logged out.',
    path: '/logout',
    title: 'Logout',
  })
}
