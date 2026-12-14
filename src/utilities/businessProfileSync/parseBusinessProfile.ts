import type {
  BusinessProfileMenu,
  BusinessProfilePhoto,
  BusinessProfilePopularTimesDay,
  BusinessProfilePopularTimesDayName,
  BusinessProfileReview,
  BusinessProfileService,
  BusinessProfileSyncData,
} from './types'

export type ParsedBusinessProfileData = Partial<Omit<BusinessProfileSyncData, 'fetchedAt'>>

const decodeHTML = (value: string): string =>
  value
    .replaceAll('&quot;', '"')
    .replaceAll('&#34;', '"')
    .replaceAll('&#39;', "'")
    .replaceAll('&amp;', '&')
    .replaceAll('&nbsp;', ' ')
    .replaceAll('\u00a0', ' ')

const cleanText = (value?: string | null): string | undefined => {
  if (!value) return undefined

  const trimmed = decodeHTML(value)
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

  return trimmed || undefined
}

const unique = <T>(values: T[]): T[] => [...new Set(values)]

const matchAll = (rawText: string, pattern: RegExp): string[] =>
  [...rawText.matchAll(pattern)]
    .map((match) => cleanText(match[1]))
    .filter((value): value is string => Boolean(value))

const extractAriaLabels = (rawText: string): string[] =>
  unique(matchAll(rawText, /\saria-label=["']([^"']+)["']/gi))

const extractHeadings = (rawText: string): string[] =>
  unique(
    matchAll(rawText, /<h[1-3][^>]*>([\s\S]*?)<\/h[1-3]>/gi).map((heading) =>
      heading.replace(/^.*?([A-Z][^<>]+)$/, '$1'),
    ),
  )

const getFirstMatchingLabel = (
  labels: string[],
  pattern: RegExp,
): { groups: RegExpMatchArray; label: string } | undefined => {
  for (const label of labels) {
    const groups = label.match(pattern)
    if (groups) return { groups, label }
  }

  return undefined
}

const cleanURL = (value?: string | null): string | undefined => {
  const cleaned = cleanText(value)
  if (!cleaned || !/^https?:\/\//i.test(cleaned)) return undefined

  return cleaned
}

const buildURLFromWebsite = (website: string | undefined, pathname: string): string | undefined => {
  if (!website) return undefined

  try {
    return new URL(pathname, website).toString()
  } catch {
    return undefined
  }
}

const normalizeImageUrl = (value?: string | null): string | undefined => {
  const cleaned = cleanText(value)
  if (!cleaned) return undefined
  if (cleaned.startsWith('//')) return `https:${cleaned}`
  if (/^https?:\/\//i.test(cleaned)) return cleaned

  return undefined
}

const getGooglePhotoKey = (url: string): string =>
  url.replace(/=w\d+-h\d+(?:-[a-z-]+)?$/i, '')

const isTinyGooglePhoto = (url: string): boolean => /=w(?:32|64|72)-h(?:32|64|72)\b/i.test(url)

const getPhotoLimit = (maxPhotos?: number): number => {
  if (typeof maxPhotos !== 'number') return Number.POSITIVE_INFINITY
  if (!Number.isFinite(maxPhotos)) return Number.POSITIVE_INFINITY

  return Math.max(0, Math.floor(maxPhotos))
}

const extractAnchorHref = (rawText: string, patterns: RegExp[]): string | undefined => {
  const anchorPattern = /<a\b[^>]*href=["']([^"']+)["'][^>]*>/gi

  for (const match of rawText.matchAll(anchorPattern)) {
    const href = cleanURL(match[1])
    const tag = decodeHTML(match[0] ?? '')

    if (href && patterns.some((pattern) => pattern.test(tag))) {
      return href
    }
  }

  return undefined
}

const isBadBusinessName = (value?: string): boolean =>
  !value ||
  /^(why this ad\??|google apps|sign in|learn more|close|collapse side panel|interactive map|show your location|zoom|layers|directions|search)$/i.test(
    value.trim(),
  ) ||
  /google maps/i.test(value) ||
  /^(open|closed)\b/i.test(value) ||
  /\b(stars?|reviews?|photo|address|phone|website|menu)\b/i.test(value)

const parseInteger = (value?: string): number | undefined => {
  if (!value) return undefined
  const parsed = Number.parseInt(value.replaceAll(',', ''), 10)
  return Number.isFinite(parsed) ? parsed : undefined
}

const dayNames: BusinessProfilePopularTimesDayName[] = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
]

const makeWeek = (): number[][] =>
  Array.from({ length: 7 }, () => Array.from({ length: 24 }, () => 0))

const toDayEntries = (week: number[][]): BusinessProfilePopularTimesDay[] =>
  week.map((data, index) => ({
    data,
    name: dayNames[index] ?? 'Monday',
  }))

const parseHour = (value: string): number | undefined => {
  const match =
    value.match(/\bat\s+(\d{1,2})(?::(\d{2}))?\s*(AM|PM)?\b/i) ??
    value.match(/\b(\d{1,2})(?::(\d{2}))?\s*(AM|PM)\b/i)
  if (!match) return undefined

  const hour = Number(match[1])
  const meridiem = match[3]?.toUpperCase()

  if (!Number.isInteger(hour)) return undefined
  if (meridiem === 'AM') return hour === 12 ? 0 : hour
  if (meridiem === 'PM') return hour === 12 ? 12 : hour + 12
  if (hour >= 0 && hour < 24) return hour

  return undefined
}

const extractName = (rawText: string, labels: string[]): string | undefined => {
  const h1 = rawText.match(/<h1[^>]*>\s*(?:<[^>]+>)*([^<]+?)(?:<[^>]+>)*\s*<\/h1>/i)
  const headingName = cleanText(h1?.[1])
  if (!isBadBusinessName(headingName)) return headingName

  const titleName = rawText.match(/<title>([^<]+?)\s+-\s+Google Maps<\/title>/i)
  const title = cleanText(titleName?.[1])
  if (!isBadBusinessName(title)) return title

  return labels.find((label) => !isBadBusinessName(label))
}

const extractRating = (
  labels: string[],
): NonNullable<BusinessProfileSyncData['rating']> | undefined => {
  const rating = getFirstMatchingLabel(labels, /^([0-9](?:\.[0-9])?) stars$/i)
  const count = getFirstMatchingLabel(labels, /^([0-9,]+) reviews$/i)
  const distribution: Record<string, number> = {}

  for (const label of labels) {
    const match = label.match(/^([1-5]) stars?, ([0-9,]+) reviews$/i)
    if (!match) continue
    const countForStars = parseInteger(match[2])
    if (countForStars !== undefined) distribution[match[1]] = countForStars
  }

  const value = rating ? Number.parseFloat(rating.groups[1]) : undefined
  const parsedCount = parseInteger(count?.groups[1])

  if (value === undefined && parsedCount === undefined && Object.keys(distribution).length === 0) {
    return undefined
  }

  return {
    count: parsedCount,
    distribution: Object.keys(distribution).length ? distribution : undefined,
    value: Number.isFinite(value) ? value : undefined,
  }
}

const extractContact = (
  rawText: string,
  labels: string[],
): BusinessProfileSyncData['contact'] | undefined => {
  const website =
    extractAnchorHref(rawText, [
      /\bdata-item-id=["']authority["']/i,
      /\baria-label=["']Website:/i,
      /\bdata-tooltip=["']Open website/i,
    ]) ?? getFirstMatchingLabel(labels, /^Website:\s*(.+)$/i)?.groups[1]
  const phone = getFirstMatchingLabel(labels, /^Phone:\s*(.+)$/i)?.groups[1]
  const appointmentUrl = getFirstMatchingLabel(labels, /^Appointments?:\s*(.+)$/i)?.groups[1]
  const menuUrl =
    extractAnchorHref(rawText, [
      /\bdata-item-id=["']menu["']/i,
      /\bdata-tooltip=["']Open menu link/i,
      /\baria-label=["']Menu:/i,
    ]) ??
    getFirstMatchingLabel(labels, /^Menu:\s*(.+)$/i)?.groups[1] ??
    (labels.some((label) => /^Open menu link$/i.test(label))
      ? buildURLFromWebsite(cleanURL(website), '/menu/')
      : undefined)

  if (!website && !phone && !appointmentUrl && !menuUrl) return undefined

  return {
    appointmentUrl: cleanText(appointmentUrl),
    menuUrl: cleanText(menuUrl),
    phone: cleanText(phone),
    website: cleanText(website),
  }
}

const extractLocation = (
  labels: string[],
): Pick<NonNullable<BusinessProfileSyncData['location']>, 'address'> | undefined => {
  const address = getFirstMatchingLabel(labels, /^Address:\s*(.+)$/i)?.groups[1]
  const cleanedAddress = cleanText(address)

  return cleanedAddress ? { address: cleanedAddress } : undefined
}

const extractHours = (labels: string[]): BusinessProfileSyncData['hours'] | undefined => {
  const status = labels.find((label) => /^(Open|Closed)\b/i.test(label) && /hours?/i.test(label))
  if (!status) return undefined
  const nextOpen = status.match(/\bOpens\s+(.+?)\s*·/i)?.[1]

  return {
    nextOpen: cleanText(nextOpen),
    openNow: /^Open\b/i.test(status),
    regular: [status],
    status,
  }
}

const extractPhotos = (rawText: string, maxPhotos?: number): BusinessProfilePhoto[] | undefined => {
  const photos: BusinessProfilePhoto[] = []
  const seen = new Set<string>()
  const limit = getPhotoLimit(maxPhotos)
  if (limit === 0) return undefined

  const pushPhoto = ({
    caption,
    imageUrl,
  }: {
    caption?: string
    imageUrl?: string
  }): boolean => {
    const normalizedURL = normalizeImageUrl(imageUrl)
    if (!normalizedURL || isTinyGooglePhoto(normalizedURL)) return photos.length >= limit

    const photoKey = getGooglePhotoKey(normalizedURL)
    if (seen.has(photoKey)) return photos.length >= limit

    seen.add(photoKey)
    photos.push({
      caption: caption || `Business photo ${photos.length + 1}`,
      imageUrl: normalizedURL,
      sourceUrl: normalizedURL,
    })

    return photos.length >= limit
  }

  const photoPattern =
    /aria-label=["']([^"']*Photo[^"']*)["'][\s\S]{0,700}?(?:src=["']([^"']+)["']|background-image:\s*url\(&quot;([^&]+)&quot;\))/gi

  for (const match of rawText.matchAll(photoPattern)) {
    const caption = cleanText(match[1])
    if (pushPhoto({ caption, imageUrl: match[2] ?? match[3] })) break
  }

  if (photos.length < limit) {
    const imagePattern = /<img\b[^>]*src=["']([^"']+)["'][^>]*>/gi

    for (const match of rawText.matchAll(imagePattern)) {
      const tag = decodeHTML(match[0] ?? '')
      const imageUrl = normalizeImageUrl(match[1])
      if (
        !imageUrl ||
        seen.has(imageUrl) ||
        !/lh3\.googleusercontent\.com/i.test(imageUrl) ||
        /mapslogo|\/a[/-]|=w72-h72|googleusercontent\.com\/a\//i.test(imageUrl) ||
        !/(gps-cs-s|grass-cs)/i.test(imageUrl) ||
        !/(DaSXdd|W7kqEc|decoding=["']async|Photo of)/i.test(tag)
      ) {
        continue
      }

      const alt = cleanText(tag.match(/\balt=["']([^"']*)["']/i)?.[1])
      if (pushPhoto({ caption: alt, imageUrl })) break
    }
  }

  if (photos.length < limit) {
    const peopleAlsoSearchStart = rawText.search(/People also search for/i)
    const source = peopleAlsoSearchStart >= 0 ? rawText.slice(0, peopleAlsoSearchStart) : rawText
    const googlePhotoPattern =
      /https:\/\/lh3\.googleusercontent\.com\/(?:gps-cs-s|grass-cs)\/[^"'&)<> ]+/gi

    for (const match of source.matchAll(googlePhotoPattern)) {
      const imageUrl = normalizeImageUrl(match[0])
      if (
        !imageUrl ||
        /mapslogo|\/a[/-]|=w64-h64|=w72-h72|googleusercontent\.com\/a\//i.test(imageUrl)
      ) {
        continue
      }

      if (pushPhoto({ imageUrl })) break
    }
  }

  return photos.length ? photos : undefined
}

const extractMenus = (
  rawText: string,
  contact?: BusinessProfileSyncData['contact'],
): BusinessProfileMenu[] | undefined => {
  const menus: BusinessProfileMenu[] = []

  if (contact?.menuUrl) {
    menus.push({
      name: 'Menu',
      url: contact.menuUrl,
    })
  }

  const seen = new Set(menus.map((menu) => menu.url).filter(Boolean))
  const menuLinkPattern = /<a\b[^>]*href=["']([^"']+)["'][^>]*>[\s\S]{0,500}?<\/a>/gi
  for (const match of rawText.matchAll(menuLinkPattern)) {
    const tag = decodeHTML(match[0] ?? '')
    if (!/\bdata-item-id=["']menu["']|\bdata-tooltip=["']Open menu link|>\s*Menu\s*</i.test(tag)) {
      continue
    }

    const url = cleanURL(match[1])
    if (!url || seen.has(url)) continue
    seen.add(url)
    menus.push({
      name: cleanText(tag) ?? 'Menu',
      url,
    })
  }

  return menus.length ? menus : undefined
}

const extractReviewTopics = (labels: string[]): BusinessProfileService[] | undefined => {
  const services = labels
    .map((label) => label.match(/^(.+), mentioned in ([0-9,]+) reviews$/i))
    .filter((match): match is RegExpMatchArray => Boolean(match))
    .map((match) => ({
      description: `Mentioned in ${match[2]} reviews`,
      name: match[1],
    }))

  return services.length ? services : undefined
}

const extractReviews = (rawText: string, maxReviews = 10): BusinessProfileReview[] | undefined => {
  const reviews: BusinessProfileReview[] = []
  const reviewPattern =
    /Photo of ([^"']+)"[\s\S]{0,2500}?aria-label=["']([1-5]) stars["'][\s\S]{0,2500}?<span class="wiI7pd">([\s\S]*?)<\/span>/gi

  for (const match of rawText.matchAll(reviewPattern)) {
    const author = cleanText(match[1])
    const rating = Number.parseInt(match[2], 10)
    const text = cleanText(match[3])
    if (!author && !text) continue

    reviews.push({
      author,
      rating: Number.isFinite(rating) ? rating : undefined,
      text,
    })

    if (reviews.length >= maxReviews) break
  }

  return reviews.length ? reviews : undefined
}

const hasHeading = (headings: string[], pattern: RegExp): boolean =>
  headings.some((heading) => pattern.test(heading))

const extractPopularTimes = (
  rawText: string,
  headings: string[],
): BusinessProfileSyncData['popularTimes'] | undefined => {
  if (!hasHeading(headings, /^Popular times$/i) && !/Popular times at/i.test(rawText)) {
    return undefined
  }

  const sectionStart = rawText.search(/aria-label=["']Popular times at/i)
  const sectionSource = sectionStart >= 0 ? rawText.slice(sectionStart, sectionStart + 60000) : rawText
  const weekBySundayFirst = makeWeek()
  const graphChunks = sectionSource.includes('g2BVhd')
    ? sectionSource.split('g2BVhd').slice(1, 8)
    : sectionSource.split('section-popular-times-graph').slice(1, 8)

  graphChunks.forEach((chunk, graphIndex) => {
    const labels = [...chunk.matchAll(/aria-label=["']([^"']+)["']/gi)].map((match) =>
      decodeHTML(match[1] ?? ''),
    )

    for (const label of labels) {
      const hour = parseHour(label)
      const percentage = label.match(/(\d{1,3})\s*%/)?.[1]
      const value = percentage ? Number(percentage) : NaN

      if (hour !== undefined && hour >= 0 && hour < 24 && Number.isFinite(value)) {
        weekBySundayFirst[graphIndex]![hour] = Math.min(100, value)
      }
    }
  })

  const hasWeeklyData = weekBySundayFirst.some((day) => day.some((value) => value > 0))
  const mondayFirstWeek = [
    weekBySundayFirst[1]!,
    weekBySundayFirst[2]!,
    weekBySundayFirst[3]!,
    weekBySundayFirst[4]!,
    weekBySundayFirst[5]!,
    weekBySundayFirst[6]!,
    weekBySundayFirst[0]!,
  ]
  const currentPopularity = parseInteger(
    sectionSource.match(/(?:Currently|Live)[^0-9]*(\d{1,3})\s*%/i)?.[1],
  )

  if (!hasWeeklyData && currentPopularity === undefined) {
    return { weekly: undefined }
  }

  return {
    currentPopularity,
    weekly: hasWeeklyData ? toDayEntries(mondayFirstWeek) : undefined,
  }
}

export const parseBusinessProfile = ({
  maxPhotos,
  maxReviews,
  rawText,
}: {
  maxPhotos?: number
  maxReviews?: number
  rawText: string
}): ParsedBusinessProfileData => {
  const labels = extractAriaLabels(rawText)
  const headings = extractHeadings(rawText)
  const name = extractName(rawText, labels)
  const rating = extractRating(labels)
  const contact = extractContact(rawText, labels)
  const location = extractLocation(labels)
  const hours = extractHours(labels)
  const menus = extractMenus(rawText, contact)
  const photos = extractPhotos(rawText, maxPhotos)
  const reviews = extractReviews(rawText, maxReviews)
  const services = extractReviewTopics(labels)
  const popularTimes = extractPopularTimes(rawText, headings)

  return {
    contact,
    hours,
    identity: {
      name,
    },
    location,
    menus,
    photos,
    popularTimes,
    rating,
    reviews,
    services,
  }
}
