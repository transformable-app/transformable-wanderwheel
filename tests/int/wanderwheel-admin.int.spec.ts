import type { PayloadRequest } from 'payload'
import { afterEach, expect, it, vi } from 'vitest'

afterEach(() => {
  vi.unstubAllEnvs()
  vi.resetModules()
})

const requestFor = (role: string) =>
  ({ user: { roleNames: [role] }, context: {} }) as PayloadRequest

it.each(['development', 'production'])('limits journal inspection in %s', async (mode) => {
  vi.stubEnv('NODE_ENV', mode)
  const { wanderwheelCollections } = await import('@/collections/Wanderwheel')
  const journals = wanderwheelCollections.filter((c) =>
    ['stops', 'rides', 'trip-shares'].includes(c.slug),
  )
  expect(journals.map((c) => c.slug)).toEqual(['stops', 'rides', 'trip-shares'])
  for (const collection of journals) {
    expect(collection.admin?.group).toBe('Wanderwheel')
    expect(collection.admin?.hidden).toBe(mode !== 'development')
    for (const role of ['Admin', 'Customer', 'Content Manager']) {
      const req = requestFor(role)
      const allowed = mode === 'development' && role === 'Admin'
      expect(await collection.access?.admin?.({ req })).toBe(allowed)
      expect(await collection.access?.read?.({ req })).toBe(allowed)
      for (const op of ['create', 'update', 'delete'] as const) {
        expect(await collection.access?.[op]?.({ req })).toBe(false)
      }
      req.context.wanderwheel = true
      expect(await collection.access?.read?.({ req })).toBe(true)
    }
  }
})

it.each(['development', 'production'])('lets admins fully manage trips in %s', async (mode) => {
  vi.stubEnv('NODE_ENV', mode)
  const { wanderwheelCollections } = await import('@/collections/Wanderwheel')
  const trips = wanderwheelCollections.find((c) => c.slug === 'trips')!
  expect(trips.admin?.group).toBe('Wanderwheel')
  expect(trips.admin?.hidden).toBe(false)
  for (const role of ['Admin', 'Customer', 'Content Manager']) {
    const req = requestFor(role)
    const allowed = role === 'Admin'
    expect(await trips.access?.admin?.({ req })).toBe(allowed)
    expect(await trips.access?.read?.({ req })).toBe(allowed)
    for (const op of ['create', 'update', 'delete'] as const) {
      expect(await trips.access?.[op]?.({ req })).toBe(allowed)
    }
  }
  // The mobile API context keeps trip reads open to any signed-in user.
  const req = requestFor('Customer')
  req.context.wanderwheel = true
  expect(await trips.access?.read?.({ req })).toBe(true)
})