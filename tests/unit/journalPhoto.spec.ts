import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { createElement } from 'react'
import { afterEach, expect, it, vi } from 'vitest'
import { JournalPhoto } from '@/components/Journal/JournalPhoto'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

it('resolves saved IDs to thumbnails and larger images with original file fallback', async () => {
  const fetchMedia = vi.fn(async () =>
    Response.json({
      alt: 'Riverside',
      url: '/original.jpg',
      sizes: { thumbnail: { url: '/thumb.jpg' }, large: { url: '/large.jpg' } },
    }),
  )
  vi.stubGlobal('fetch', fetchMedia)
  const props = { mediaId: 'a/b', alt: 'Stop' }
  const { rerender } = render(createElement(JournalPhoto, props))
  const img = await screen.findByAltText('Riverside')
  expect(fetchMedia).toHaveBeenCalledWith('/api/media/a%2Fb?depth=0', expect.anything())
  expect(img.getAttribute('src')).toBe('/thumb.jpg')
  rerender(createElement(JournalPhoto, { ...props, full: true }))
  expect(img.getAttribute('src')).toBe('/large.jpg')
  fireEvent.error(img)
  expect(img.getAttribute('src')).toBe('/original.jpg')
  fireEvent.error(img)
  expect(screen.getByText('Photo unavailable')).toBeTruthy()
})

it('clears the previous photo when switching to a missing attachment', async () => {
  vi.stubGlobal(
    'fetch',
    vi
      .fn()
      .mockResolvedValueOnce(Response.json({ url: '/first.jpg' }))
      .mockResolvedValueOnce(new Response(null, { status: 404 })),
  )
  const { rerender } = render(createElement(JournalPhoto, { mediaId: '1', alt: 'First' }))
  await screen.findByAltText('First')
  rerender(createElement(JournalPhoto, { mediaId: '2', alt: 'Second' }))
  expect(screen.queryByRole('img')).toBeNull()
  expect(await screen.findByText('Photo unavailable')).toBeTruthy()
})
