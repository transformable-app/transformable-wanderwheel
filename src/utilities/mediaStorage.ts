import path from 'path'

export const MEDIA_URL_PREFIX = '/media'

export const getMediaStaticDir = (): string => {
  const configuredDir = process.env.PAYLOAD_MEDIA_DIR?.trim()

  if (configuredDir) {
    return path.isAbsolute(configuredDir)
      ? configuredDir
      : path.resolve(process.cwd(), configuredDir)
  }

  return path.resolve(process.cwd(), 'public/media')
}
