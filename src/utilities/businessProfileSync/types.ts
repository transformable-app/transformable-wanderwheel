export type BusinessProfileFetchTransport = 'direct' | 'firecrawl'

export type BusinessProfileFetchResult = {
  rawText: string
  transport: BusinessProfileFetchTransport
}

export type BusinessProfileSyncOverrides = {
  enabled?: boolean
  fetchTransport?: BusinessProfileFetchTransport
  firecrawlTimeoutMs?: number
  firecrawlWaitForMs?: number
  googleCookie?: string
  logRawHtml?: boolean
  maxPhotosPerProfile?: number
  maxProfilesPerRun?: number
  maxReviewsPerProfile?: number
  scrapeRequestDelayMs?: number
}

export type BusinessProfileMenu = {
  description?: string
  imageUrl?: string
  name: string
  url?: string
}

export type BusinessProfilePhoto = {
  caption?: string
  imageUrl?: string
  media?: number | string
  sourceUrl?: string
}

export type BusinessProfileReview = {
  author?: string
  publishedAt?: string
  rating?: number
  text?: string
}

export type BusinessProfileService = {
  description?: string
  name: string
}

export type BusinessProfileQuestion = {
  answer?: string
  question?: string
}

export type BusinessProfileRelatedPlace = {
  address?: string
  categories?: string[]
  coordinates?: { lat: number; lng: number }
  imageUrl?: string
  name?: string
  rating?: {
    count?: number
    value?: number
  }
}

export type BusinessProfilePopularTimesDayName =
  | 'Monday'
  | 'Tuesday'
  | 'Wednesday'
  | 'Thursday'
  | 'Friday'
  | 'Saturday'
  | 'Sunday'

export type BusinessProfilePopularTimesDay = {
  data: number[]
  name: BusinessProfilePopularTimesDayName
}

export type BusinessProfilePopularTimes = {
  currentPopularity?: number
  timeSpent?: [number, number]
  waitTimes?: BusinessProfilePopularTimesDay[]
  weekly?: BusinessProfilePopularTimesDay[]
}

export type BusinessProfileSyncData = {
  amenities?: string[]
  contact?: {
    appointmentUrl?: string
    menuUrl?: string
    phone?: string
    website?: string
  }
  fetchedAt: string
  hours?: {
    nextOpen?: string
    openNow?: boolean
    regular?: unknown[]
    special?: unknown[]
    status?: string
  }
  identity?: {
    categories?: string[]
    description?: string
    name?: string
    ownerName?: string
    profileImageUrl?: string
  }
  location?: {
    address?: string
    addressLines?: string[]
    city?: string
    coordinates?: { lat: number; lng: number }
    country?: string
    mapsUrl?: string
    plusCode?: string
    postalCode?: string
    region?: string
  }
  photos?: BusinessProfilePhoto[]
  menus?: BusinessProfileMenu[]
  popularTimes?: BusinessProfilePopularTimes
  rating?: {
    count?: number
    distribution?: Record<string, number>
    priceLevel?: string
    value?: number
  }
  questions?: BusinessProfileQuestion[]
  relatedPlaces?: BusinessProfileRelatedPlace[]
  reviews?: BusinessProfileReview[]
  services?: BusinessProfileService[]
}
