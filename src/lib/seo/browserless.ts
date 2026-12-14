import type { File as PayloadFile } from 'payload'

const SCREENSHOT_WIDTH = 1440
const SCREENSHOT_HEIGHT = 900
const MAX_SCREENSHOT_BYTES = 20 * 1024 * 1024
const REQUEST_TIMEOUT_MS = 120_000

const buildScreenshotFilename = (pageUrl: string): string => {
  try {
    const url = new URL(pageUrl)
    const slug = url.pathname.replace(/^\//, '').replace(/\//g, '-').replace(/[^\w.-]+/g, '-') || 'home'
    return `seo-homepage-${slug}.png`.slice(0, 200)
  } catch {
    return 'seo-homepage.png'
  }
}

export const captureBrowserlessHomepage = async ({
  pageUrl,
  token,
  url,
}: {
  pageUrl: string
  token?: string
  url: string
}): Promise<PayloadFile> => {
  const baseUrl = url.trim().replace(/\/$/, '')
  const endpoint = new URL('/chromium/screenshot', `${baseUrl}/`)
  if (token?.trim()) endpoint.searchParams.set('token', token.trim())

  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)

  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        url: pageUrl,
        viewport: { width: SCREENSHOT_WIDTH, height: SCREENSHOT_HEIGHT },
        options: { fullPage: true, type: 'png' },
      }),
      signal: controller.signal,
    })

    if (!response.ok) {
      throw new Error(`Browserless screenshot request failed (${response.status})`)
    }

    const mimetype = response.headers.get('content-type')?.split(';')[0].trim() || 'image/png'
    if (!mimetype.startsWith('image/')) {
      throw new Error('Browserless returned a non-image response')
    }

    const data = Buffer.from(await response.arrayBuffer())
    if (data.byteLength === 0) throw new Error('Browserless returned an empty screenshot')
    if (data.byteLength > MAX_SCREENSHOT_BYTES) throw new Error('Browserless screenshot exceeded the 20 MB limit')

    return {
      name: buildScreenshotFilename(pageUrl),
      data,
      mimetype,
      size: data.byteLength,
    }
  } finally {
    clearTimeout(timeout)
  }
}
