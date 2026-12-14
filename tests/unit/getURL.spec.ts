import { afterEach, describe, expect, it } from 'vitest'

import { getConfiguredPublicSiteURL, getRuntimePublicSiteURL } from '@/utilities/getURL'

const envNames = [
  'SERVER_URL',
  'server_url',
  'NEXT_PUBLIC_SERVER_URL',
  'next_public_server_url',
  'VERCEL_PROJECT_PRODUCTION_URL',
] as const

const originalEnv = Object.fromEntries(envNames.map((name) => [name, process.env[name]]))

function resetEnv() {
  for (const name of envNames) {
    const original = originalEnv[name]
    if (typeof original === 'undefined') {
      delete process.env[name]
    } else {
      process.env[name] = original
    }
  }
}

function clearEnv() {
  for (const name of envNames) {
    delete process.env[name]
  }
}

describe('public site URL utilities', () => {
  afterEach(resetEnv)

  it('prefers SERVER_URL over a stale NEXT_PUBLIC_SERVER_URL', () => {
    clearEnv()
    process.env.SERVER_URL = 'https://profile.example.com/'
    process.env.NEXT_PUBLIC_SERVER_URL = 'http://localhost:3000'

    expect(getConfiguredPublicSiteURL()).toBe('https://profile.example.com')
    expect(getRuntimePublicSiteURL()).toBe('https://profile.example.com')
  })

  it('accepts lowercase server_url from Docker environment UIs', () => {
    clearEnv()
    process.env.server_url = 'https://profile.example.com/'
    process.env.NEXT_PUBLIC_SERVER_URL = 'http://localhost:3000'

    expect(getConfiguredPublicSiteURL()).toBe('https://profile.example.com')
    expect(getRuntimePublicSiteURL()).toBe('https://profile.example.com')
  })

  it('falls back to localhost only when no runtime URL exists', () => {
    clearEnv()

    expect(getConfiguredPublicSiteURL()).toBeUndefined()
    expect(getRuntimePublicSiteURL()).toBe('http://localhost:3000')
  })
})
