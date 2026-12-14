import type { BusinessProfilePhoto, BusinessProfileSyncData } from './types'

const isGoogleUserContent = (url: string): boolean => /googleusercontent\.com/i.test(url)

/** Largest dimension encoded in a Google usercontent URL (=w-h or =s), if present. */
export const parseGooglePhotoMaxSide = (url: string): number | undefined => {
  const sMatch = url.match(/=s(\d+)(?:-[a-z0-9-]*)?$/i)
  if (sMatch) {
    const n = Number.parseInt(sMatch[1], 10)
    return Number.isFinite(n) ? n : undefined
  }

  const whMatch = url.match(/=w(\d+)-h(\d+)/i)
  if (whMatch) {
    const w = Number.parseInt(whMatch[1], 10)
    const h = Number.parseInt(whMatch[2], 10)
    if (!Number.isFinite(w) || !Number.isFinite(h)) return undefined
    return Math.max(w, h)
  }

  return undefined
}

/** Request a larger variant from Google's CDN when the URL encodes a small render. */
export const upgradeSmallGooglePhotoUrl = (url: string, minSide = 800): string => {
  if (!isGoogleUserContent(url)) return url

  const maxSide = parseGooglePhotoMaxSide(url)
  if (maxSide === undefined || maxSide >= minSide) return url

  return url.replace(/=[whs]\d+.*$/i, '=s2048')
}

const upgradePhoto = (photo: BusinessProfilePhoto, minSide: number): BusinessProfilePhoto => {
  const next = (url?: string) => (url ? upgradeSmallGooglePhotoUrl(url, minSide) : url)

  return {
    ...photo,
    imageUrl: next(photo.imageUrl),
    sourceUrl: next(photo.sourceUrl),
  }
}

export const upgradeSmallGooglePhotosInSyncData = (
  data: BusinessProfileSyncData,
  minSide = 800,
): BusinessProfileSyncData => {
  if (!data.photos?.length) return data

  return {
    ...data,
    photos: data.photos.map((photo) => upgradePhoto(photo, minSide)),
  }
}
