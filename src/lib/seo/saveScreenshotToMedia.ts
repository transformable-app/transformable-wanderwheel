import type { File as PayloadFile, Payload, PayloadRequest } from 'payload'

const buildScreenshotFilename = (pageUrl: string): string => {
  try {
    const url = new URL(pageUrl)
    const slug = url.pathname.replace(/^\//, '').replace(/\//g, '-').replace(/[^\w.-]+/g, '-') || 'home'

    return `seo-scan-${slug}.png`.slice(0, 200)
  } catch {
    return `seo-scan-${Date.now()}.png`
  }
}

const screenshotSourceToFile = async ({ apiKey, pageUrl, source, url }: { apiKey?: string; pageUrl: string; source: string; url?: string }): Promise<PayloadFile> => {
  if (source.startsWith('data:')) {
    const match = source.match(/^data:([^;]+);base64,(.+)$/)

    if (!match) {
      throw new Error('Invalid screenshot data URL')
    }

    const [, mimetype, base64] = match
    const data = Buffer.from(base64, 'base64')

    return {
      name: buildScreenshotFilename(pageUrl),
      data,
      mimetype,
      size: data.byteLength,
    }
  }

  const screenshotUrl = url ? new URL(source, url).href : source
  const response = await fetch(screenshotUrl, {
    method: 'GET',
    headers: apiKey ? { Authorization: `Bearer ${apiKey}` } : undefined,
  })

  if (!response.ok) {
    throw new Error(`Failed to fetch screenshot (${response.status})`)
  }

  const data = Buffer.from(await response.arrayBuffer())
  const pathname = new URL(screenshotUrl).pathname
  const extension = pathname.split('.').pop()?.toLowerCase()
  const mimetype =
    response.headers.get('content-type') ||
    (extension === 'jpg' || extension === 'jpeg' ? 'image/jpeg' : 'image/png')

  return {
    name: buildScreenshotFilename(pageUrl),
    data,
    mimetype,
    size: data.byteLength,
  }
}

export const saveScreenshotToMedia = async ({
  alt,
  apiKey,
  pageUrl,
  payload,
  req,
  screenshot,
  url,
}: {
  alt?: string | null
  apiKey?: string
  pageUrl: string
  payload: Payload
  req: PayloadRequest
  screenshot?: string | null
  url?: string
}): Promise<string | null> => {
  if (!screenshot) {
    return null
  }

  try {
    const file = await screenshotSourceToFile({ apiKey, pageUrl, source: screenshot, url })
    const media = await payload.create({
      collection: 'media',
      data: {
        alt: alt?.trim() || `Screenshot of ${pageUrl}`,
      },
      file,
      overrideAccess: true,
      req,
    })

    return String(media.id)
  } catch (error) {
    payload.logger.warn(
      `Failed to save screenshot for ${pageUrl}: ${error instanceof Error ? error.message : String(error)}`,
    )
    return null
  }
}
