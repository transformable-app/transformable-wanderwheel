// @vitest-environment node
import { afterEach, expect, it, vi } from 'vitest'
import { MobileError, wanderwheel } from '@/lib/wanderwheel/client'

afterEach(() => vi.unstubAllGlobals())

it('registers on the selected server without sending an existing session token', async () => {
  const fetch = vi.fn(async () => Response.json({ email: 'traveler@example.com' }))
  vi.stubGlobal('fetch', fetch)
  const token = vi.fn(async () => 'existing-token')
  await wanderwheel('https://custom.example/', token).registerFree(
    ' Traveler@Example.com ',
    'long-test-password',
    { name: ' Traveler ' },
  )
  expect(fetch).toHaveBeenCalledWith(
    'https://custom.example/api/wanderwheel/account',
    expect.objectContaining({
      method: 'POST',
      credentials: 'omit',
      body: JSON.stringify({
        plan: 'follower',
        email: 'traveler@example.com',
        password: 'long-test-password',
        name: 'Traveler',
      }),
    }),
  )
  expect(token).not.toHaveBeenCalled()
})

it('deletes only the authenticated account on the selected server', async () => {
  const fetch = vi.fn(async () => Response.json({ ok: true }))
  vi.stubGlobal('fetch', fetch)
  const result = await wanderwheel(
    'https://custom.example/',
    async () => 'session-token',
  ).deleteAccount('current-password')
  expect(result).toEqual({ ok: true })
  expect(fetch).toHaveBeenCalledWith(
    'https://custom.example/api/wanderwheel/account',
    expect.objectContaining({
      method: 'DELETE',
      credentials: 'omit',
      headers: { 'Content-Type': 'application/json', Authorization: 'JWT session-token' },
      body: JSON.stringify({ password: 'current-password' }),
    }),
  )
})

it('surfaces password verification failures without treating them as deletion success', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () =>
      Response.json(
        { error: 'Unable to verify your password. Please try again.' },
        { status: 403 },
      ),
    ),
  )
  const result = wanderwheel('https://custom.example', async () => 'session-token').deleteAccount(
    'wrong-password',
  )
  await expect(result).rejects.toBeInstanceOf(MobileError)
  await expect(result).rejects.toMatchObject({
    status: 403,
    message: 'Unable to verify your password. Please try again.',
  })
})

it('passes a named native photo through multipart with the session token', async () => {
  const append = vi.fn()
  vi.stubGlobal(
    'FormData',
    class {
      append = append
    },
  )
  const fetch = vi.fn(async () => Response.json({ doc: { id: 'photo' } }))
  vi.stubGlobal('fetch', fetch)
  const photo = { uri: 'file:///photo.jpg', name: 'photo.jpg', type: 'image/jpeg' }
  const client = wanderwheel('https://custom.example/', async () => 'token')
  expect(await client.uploadMedia(photo)).toEqual({ id: 'photo' })
  expect(append).toHaveBeenCalledWith('file', photo)
  expect(fetch).toHaveBeenCalledWith(
    'https://custom.example/api/media',
    expect.objectContaining({
      method: 'POST',
      headers: { Authorization: 'JWT token' },
      body: expect.any(FormData),
    }),
  )
})
