import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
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

it('shows a video poster with its duration and plays the original file', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () =>
      Response.json({
        mimeType: 'video/mp4',
        mediaKind: 'video',
        durationSeconds: 42,
        url: '/clip.mp4',
        sizes: { thumbnail: { url: '/poster.jpg' } },
      }),
    ),
  )
  const { rerender, container } = render(createElement(JournalPhoto, { mediaId: 'v', alt: 'Clip' }))
  expect((await screen.findByAltText('Clip')).getAttribute('src')).toBe('/poster.jpg')
  expect(screen.getByText('0:42')).toBeTruthy()
  rerender(createElement(JournalPhoto, { mediaId: 'v', alt: 'Clip', full: true }))
  const video = container.querySelector('video')!
  expect(video.getAttribute('src')).toBe('/clip.mp4')
  expect(video.hasAttribute('controls')).toBe(true)
  fireEvent.error(video)
  expect(screen.getByText('Video unavailable')).toBeTruthy()
})

it('waits for background processing and then shows the video', async () => {
  vi.stubGlobal(
    'fetch',
    vi
      .fn()
      .mockResolvedValueOnce(
        Response.json({ mediaKind: 'video', url: '/raw.mov', processingStatus: 'pending' }),
      )
      .mockResolvedValueOnce(
        Response.json({ mediaKind: 'video', url: '/done.mp4', processingStatus: 'ready' }),
      ),
  )
  vi.useFakeTimers({ shouldAdvanceTime: true })
  try {
    const { container } = render(
      createElement(JournalPhoto, { mediaId: 'p', alt: 'Clip', full: true }),
    )
    await screen.findByText('Processing video…')
    await vi.advanceTimersByTimeAsync(3000)
    await waitFor(() => expect(container.querySelector('video')?.getAttribute('src')).toBe('/done.mp4'))
  } finally {
    vi.useRealTimers()
  }
})

it('shows why video processing failed', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () =>
      Response.json({
        mediaKind: 'video',
        url: '/raw.mov',
        processingStatus: 'failed',
        processingError: 'Could not process',
      }),
    ),
  )
  render(createElement(JournalPhoto, { mediaId: 'f', alt: 'Clip', full: true }))
  expect(await screen.findByText('Could not process')).toBeTruthy()
})
