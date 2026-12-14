import type {
  BusinessProfilePhoto,
  BusinessProfilePopularTimes,
  BusinessProfilePopularTimesDay,
  BusinessProfileRelatedPlace,
  BusinessProfileReview,
  BusinessProfileService,
  BusinessProfileSyncData,
} from './types'

const dayNames: BusinessProfilePopularTimesDay['name'][] = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
]

const indexGet = (value: unknown, ...indexes: number[]): unknown => {
  let current = value

  for (const index of indexes) {
    if (!Array.isArray(current) || index < 0 || index >= current.length) return undefined
    current = current[index]
  }

  return current
}

const toNumber = (value: unknown): number | undefined =>
  typeof value === 'number' && Number.isFinite(value) ? value : undefined

const toString = (value: unknown): string | undefined =>
  typeof value === 'string' && value.trim() ? value.trim() : undefined

const isHttpURL = (value: string): boolean => /^https?:\/\//i.test(value)

const isPhone = (value: string): boolean => /^\+?[\d\s().-]{7,}$/.test(value)

const cleanURL = (value: string | undefined): string | undefined => {
  if (!value) return undefined

  const withProtocol = value.startsWith('//') ? `https:${value}` : value
  const parseable = withProtocol.startsWith('/url?')
    ? `https://www.google.com${withProtocol}`
    : withProtocol

  try {
    const parsed = new URL(parseable)
    const redirected = parsed.pathname === '/url' ? parsed.searchParams.get('q') : null

    return redirected || withProtocol
  } catch {
    return withProtocol
  }
}

const isIgnoredURL = (value: string): boolean =>
  /google(?:usercontent)?|gstatic|schema\.org|openstreetmap|proofpoint/i.test(value)

const isImageURL = (value: string): boolean => /googleusercontent\.com/i.test(value)

const walk = (value: unknown, visit: (entry: unknown) => void): void => {
  visit(value)

  if (Array.isArray(value)) {
    for (const item of value) {
      walk(item, visit)
    }
  }
}

const makeWeek = (): number[][] =>
  Array.from({ length: 7 }, () => Array.from({ length: 24 }, () => 0))

const toDayEntries = (week: number[][]): BusinessProfilePopularTimesDay[] =>
  week.map((data, index) => ({
    data,
    name: dayNames[index] ?? 'Monday',
  }))

const parseWaitMinutes = (value: unknown): number => {
  if (typeof value !== 'string') return 0

  const digits = value.match(/\d+/g)?.map(Number) ?? []
  if (digits.length === 0) return 0
  if (value.includes('min')) return digits[0] ?? 0
  if (value.includes('hour')) {
    if (digits.length === 1) return (digits[0] ?? 0) * 60
    return (digits[0] ?? 0) * 60 + (digits[1] ?? 0)
  }

  return 0
}

const parseTimeSpent = (value: unknown): [number, number] | undefined => {
  if (typeof value !== 'string') return undefined

  const nums = [...value.replaceAll(',', '.').matchAll(/\d*\.\d+|\d+/g)].map((match) =>
    Number(match[0]),
  )
  if (nums.length === 0) return undefined

  const containsMin = value.includes('min')
  const containsHour = value.includes('hour') || value.includes('hr')

  if (containsMin && containsHour) {
    return [Math.round(nums[0] ?? 0), Math.round((nums[1] ?? 0) * 60)]
  }

  if (containsHour) {
    return [
      Math.round((nums[0] ?? 0) * 60),
      Math.round((nums.length === 1 ? nums[0] : nums[1]) ?? 0) * 60,
    ]
  }

  if (containsMin) {
    return [Math.round(nums[0] ?? 0), Math.round((nums.length === 1 ? nums[0] : nums[1]) ?? 0)]
  }

  return undefined
}

const parsePopularityForWeek = (
  popularity: unknown,
): Pick<BusinessProfilePopularTimes, 'waitTimes' | 'weekly'> => {
  if (!Array.isArray(popularity)) return {}

  const popularWeek = makeWeek()
  const waitWeek = makeWeek()

  for (const day of popularity) {
    if (!Array.isArray(day)) continue

    let dayNo = typeof day[0] === 'number' ? day[0] : NaN
    const popTimes = day[1]
    if (!Number.isInteger(dayNo) || !Array.isArray(popTimes)) continue

    for (const hourInfo of popTimes) {
      if (!Array.isArray(hourInfo)) continue

      const hour = typeof hourInfo[0] === 'number' ? hourInfo[0] : NaN
      const value = typeof hourInfo[1] === 'number' ? hourInfo[1] : NaN

      if (Number.isInteger(hour) && hour >= 0 && hour < 24 && Number.isFinite(value)) {
        popularWeek[dayNo - 1]![hour] = Math.max(0, Math.min(100, value))
      }

      if (hourInfo.length > 5 && Number.isInteger(hour) && hour >= 0 && hour < 24) {
        waitWeek[dayNo - 1]![hour] = parseWaitMinutes(hourInfo[3])
      }

      if (hourInfo[0] === 23) {
        dayNo = (dayNo % 7) + 1
      }
    }
  }

  const weekly = popularWeek.some((day) => day.some(Boolean)) ? toDayEntries(popularWeek) : undefined
  const waitTimes = waitWeek.some((day) => day.some(Boolean)) ? toDayEntries(waitWeek) : undefined

  return { waitTimes, weekly }
}

const parseWrappedGoogleResponse = (rawText: string): unknown => {
  const beforeComment = rawText.split('/*""*/')[0] ?? rawText
  const jsonEnd = beforeComment.lastIndexOf('}')
  const jsonText = jsonEnd >= 0 ? beforeComment.slice(0, jsonEnd + 1) : beforeComment
  const outer = JSON.parse(jsonText) as { d?: unknown }

  if (typeof outer.d !== 'string') {
    throw new Error('Google Maps response did not include a string d payload')
  }

  return JSON.parse(outer.d.slice(4))
}

const getCandidateInfos = (jdata: unknown): unknown[] => {
  const resultRows = indexGet(jdata, 0, 1)
  const candidates: unknown[] = []

  if (Array.isArray(resultRows)) {
    for (const row of resultRows) {
      const info = indexGet(row, 14)
      if (info && !candidates.includes(info)) {
        candidates.push(info)
      }
    }
  }

  return candidates
}

const hasRawPopularTimes = (info: unknown): boolean => Array.isArray(indexGet(info, 84, 0))

const getBestInfo = (jdata: unknown): unknown => {
  const candidates = getCandidateInfos(jdata)

  return candidates.find(hasRawPopularTimes) ?? candidates[0]
}

const parseCategories = (info: unknown): string[] | undefined => {
  const categories = [
    ...(Array.isArray(indexGet(info, 13))
      ? (indexGet(info, 13) as unknown[]).map(toString)
      : [toString(indexGet(info, 13, 0))]),
    toString(indexGet(info, 76, 0, 0)),
    toString(indexGet(info, 76, 0, 1)),
  ].filter((category): category is string => Boolean(category))
  const normalized: string[] = []
  const seen = new Set<string>()

  for (const category of categories) {
    const key = category.toLowerCase()
    if (seen.has(key)) continue

    seen.add(key)
    normalized.push(category)
  }

  return normalized.length ? normalized : undefined
}

const parseCoordinates = (info: unknown): { lat: number; lng: number } | undefined => {
  const lat = toNumber(indexGet(info, 9, 2))
  const lng = toNumber(indexGet(info, 9, 3))

  return lat !== undefined && lng !== undefined ? { lat, lng } : undefined
}

const parseAddressComponents = (
  info: unknown,
): Omit<NonNullable<BusinessProfileSyncData['location']>, 'address' | 'coordinates' | 'mapsUrl'> => {
  const componentRow = indexGet(info, 183, 1)
  const plusCode = toString(indexGet(info, 183, 2, 1, 0))
  const addressLines = Array.isArray(indexGet(info, 183, 0, 0, 1))
    ? (indexGet(info, 183, 0, 0, 1) as unknown[])
        .map((line) => (Array.isArray(line) ? toString(line[0]) : toString(line)))
        .filter((line): line is string => Boolean(line))
    : undefined

  return {
    addressLines: addressLines?.length ? addressLines : undefined,
    city: toString(indexGet(componentRow, 3)),
    country: toString(indexGet(componentRow, 6)),
    plusCode,
    postalCode: toString(indexGet(componentRow, 4)),
    region: toString(indexGet(componentRow, 5)),
  }
}

const collectStrings = (value: unknown): string[] => {
  const strings: string[] = []

  walk(value, (entry) => {
    if (typeof entry === 'string' && entry.trim()) {
      strings.push(entry.trim())
    }
  })

  return strings
}

const findFirstURL = (value: unknown): string | undefined =>
  collectStrings(value)
    .map(cleanURL)
    .find((entry): entry is string => Boolean(entry && isHttpURL(entry) && !isIgnoredURL(entry)))

const findLabeledURL = (value: unknown, labelPattern: RegExp): string | undefined => {
  if (!Array.isArray(value)) return undefined

  for (const entry of value) {
    if (!Array.isArray(entry)) continue

    const strings = collectStrings(entry)
    const hasLabel = strings.some((string) => labelPattern.test(string))
    if (!hasLabel) {
      const nested = findLabeledURL(entry, labelPattern)
      if (nested) return nested
      continue
    }

    const url = strings
      .map(cleanURL)
      .find((string): string is string =>
        Boolean(string && isHttpURL(string) && !isIgnoredURL(string)),
      )
    if (url) return url
  }

  return undefined
}

const parseWebsite = (info: unknown): string | undefined => {
  const candidates = [
    findFirstURL(indexGet(info, 7)),
    findLabeledURL(info, /^website$|official site/i),
    cleanURL(toString(indexGet(info, 7, 0))),
    toString(indexGet(info, 7, 1)),
    toString(indexGet(info, 7, 2)),
  ]

  return candidates.find((value): value is string =>
    Boolean(value && isHttpURL(value) && !isIgnoredURL(value)),
  )
}

const parseMenuUrl = (info: unknown): string | undefined => {
  const candidates = [
    findFirstURL(indexGet(info, 38)),
    findFirstURL(indexGet(info, 100)),
    findLabeledURL(info, /^menu$|order online|view menu/i),
    cleanURL(toString(indexGet(info, 38, 0))),
    toString(indexGet(info, 38, 1)),
    toString(indexGet(info, 38, 2)),
    cleanURL(toString(indexGet(info, 100, 0, 0))),
    toString(indexGet(info, 100, 0, 1)),
  ]

  return candidates.find((value): value is string =>
    Boolean(value && isHttpURL(value) && !isIgnoredURL(value)),
  )
}

const parseAppointmentUrl = (info: unknown): string | undefined =>
  [...collectStrings(indexGet(info, 75)), ...collectStrings(indexGet(info, 46))]
    .map(cleanURL)
    .find((value): value is string =>
      Boolean(
        value &&
          isHttpURL(value) &&
          !isIgnoredURL(value) &&
          /\b(reserv|booking|book|party|event|tripleseat)\b/i.test(value),
      ),
    )

const parsePhone = (info: unknown): string | undefined => {
  const candidates = [
    toString(indexGet(info, 178, 0, 0)),
    toString(indexGet(info, 178, 0, 1)),
    toString(indexGet(info, 3)),
  ]

  return candidates.find((value): value is string => Boolean(value && isPhone(value)))
}

const attributeGroupTitles: Record<string, string> = {
  amenities: 'Amenities',
  atmosphere: 'Atmosphere',
  children: 'Children',
  crowd: 'Crowd',
  dining_options: 'Dining options',
  highlights: 'Highlights',
  offerings: 'Offerings',
  parking: 'Parking',
  payments: 'Payments',
  pets: 'Pets',
  planning: 'Planning',
  popular_for: 'Popular for',
  service_options: 'Service options',
}

const isPositiveAttribute = (attribute: unknown[]): boolean => {
  const explicitValue = indexGet(attribute, 2, 1, 0, 0)
  if (explicitValue === 0) return false
  if (explicitValue === 1) return true

  const value = indexGet(attribute, 2, 0)
  if (value === 1) return true

  const detailValue = indexGet(attribute, 2, 3, 1)
  return detailValue === 1
}

const getAttributeName = (attribute: unknown[]): string | undefined => {
  const detailName = toString(indexGet(attribute, 2, 3, 2))
  const name = toString(attribute[1])

  return detailName ?? name
}

const parseAttributeGroups = (
  info: unknown,
): Pick<BusinessProfileSyncData, 'amenities' | 'services'> => {
  const amenities: string[] = []
  const services: BusinessProfileService[] = []
  const seenAmenities = new Set<string>()
  const seenServices = new Set<string>()

  walk(info, (entry) => {
    if (!Array.isArray(entry)) return

    const groupKey = toString(entry[0])
    if (!groupKey || !(groupKey in attributeGroupTitles)) return

    const groupTitle = toString(entry[1]) ?? attributeGroupTitles[groupKey]
    const attributes = entry[2]
    if (!Array.isArray(attributes)) return

    for (const attribute of attributes) {
      if (!Array.isArray(attribute) || !isPositiveAttribute(attribute)) continue

      const name = getAttributeName(attribute)
      if (!name) continue

      const key = name.toLowerCase()
      if (groupKey === 'amenities') {
        if (seenAmenities.has(key)) continue
        seenAmenities.add(key)
        amenities.push(name)
        continue
      }

      if (seenServices.has(key)) continue
      seenServices.add(key)
      services.push({
        description: groupTitle,
        name,
      })
    }
  })

  return {
    amenities: amenities.length ? amenities : undefined,
    services: services.length ? services : undefined,
  }
}

const isDayName = (value: string): value is BusinessProfilePopularTimesDay['name'] =>
  dayNames.includes(value as BusinessProfilePopularTimesDay['name'])

const collectDeepHourRows = (info: unknown): string[] => {
  const rows: string[] = []

  walk(info, (entry) => {
    if (!Array.isArray(entry)) return

    const day = toString(entry[0])
    const hours = toString(indexGet(entry, 3, 0, 0))

    if (day && isDayName(day) && hours) {
      rows.push(`${day}: ${hours}`)
    }
  })

  return [...new Set(rows)]
}

const parseHours = (info: unknown): BusinessProfileSyncData['hours'] | undefined => {
  const regular = indexGet(info, 34, 1)
  const status =
    toString(indexGet(info, 34, 4, 4)) ??
    toString(indexGet(info, 34, 6, 0)) ??
    collectStrings(info).find((entry) => /^(Open|Closed)\b/i.test(entry))
  const directRows = Array.isArray(regular)
    ? regular
        .map((row) => {
          if (!Array.isArray(row)) return undefined
          const day = toString(row[0])
          const hours = Array.isArray(row[1])
            ? row[1].map(toString).filter(Boolean).join(', ')
            : toString(row[1])

          return day && hours ? `${day}: ${hours}` : undefined
        })
        .filter((row): row is string => Boolean(row))
    : []
  const rows = directRows.length ? directRows : collectDeepHourRows(info)

  if (!status && rows.length === 0) return undefined

  return {
    nextOpen: status?.match(/\bOpens\s+(.+?)(?:\s*·|$)/i)?.[1],
    openNow: status ? /^open\b/i.test(status) : undefined,
    regular: rows.length ? rows : status ? [status] : undefined,
    status,
  }
}

const parseDeepFallbacks = (
  info: unknown,
): Pick<NonNullable<BusinessProfileSyncData['contact']>, 'phone'> => {
  let phone: string | undefined

  walk(info, (entry) => {
    if (typeof entry !== 'string') return

    if (!phone && isPhone(entry)) {
      phone = entry
    }
  })

  return { phone }
}

const parseReviews = (info: unknown): BusinessProfileReview[] | undefined => {
  const reviews: BusinessProfileReview[] = []
  const seen = new Set<string>()
  const primaryReviews = indexGet(info, 52, 0)
  const snippetReviews = indexGet(info, 31, 1)

  const addReview = (review: BusinessProfileReview): void => {
    if (!review.author && !review.text) return

    const key = [review.author, review.publishedAt, review.rating, review.text].filter(Boolean).join('|')
    if (seen.has(key)) return

    seen.add(key)
    reviews.push(review)
  }

  if (Array.isArray(primaryReviews)) {
    for (const entry of primaryReviews) {
      if (!Array.isArray(entry)) continue

      addReview({
        author: toString(indexGet(entry, 0, 1)),
        publishedAt: toString(entry[1]),
        rating: toNumber(entry[4]),
        text: toString(entry[3]),
      })
    }
  }

  if (Array.isArray(snippetReviews)) {
    for (const entry of snippetReviews) {
      if (!Array.isArray(entry)) continue

      addReview({
        author: toString(indexGet(entry, 0, 1)),
        rating: toNumber(entry[10]),
        text: toString(entry[1])?.replace(/^"|"$/g, ''),
      })
    }
  }

  return reviews.length ? reviews : undefined
}

const getPhotoKey = (url: string): string => url.replace(/=[whs]\d+.*$/i, '')

const parsePhotos = (info: unknown): BusinessProfilePhoto[] | undefined => {
  const photos: BusinessProfilePhoto[] = []
  const seen = new Set<string>()

  const collectPhoto = (entry: unknown): void => {
    if (!Array.isArray(entry)) return

    const imageUrl = cleanURL(toString(indexGet(entry, 6, 0)))
    if (!imageUrl || !isImageURL(imageUrl)) return

    const galleryLabel = toString(indexGet(entry, 6, 1))
    if (galleryLabel && /^\d+\+?\s+photos?$/i.test(galleryLabel)) return

    const caption =
      toString(indexGet(entry, 21, 3, 5, 0)) ??
      toString(indexGet(entry, 3)) ??
      galleryLabel ??
      toString(entry[18])
    const key = getPhotoKey(imageUrl)
    if (seen.has(key)) return

    seen.add(key)
    photos.push({
      caption,
      imageUrl,
      sourceUrl: imageUrl,
    })
  }

  for (const container of [indexGet(info, 37), indexGet(info, 72), indexGet(info, 52)]) {
    walk(container, collectPhoto)
  }

  return photos.length ? photos : undefined
}

const parseRelatedPlaces = (info: unknown): BusinessProfileRelatedPlace[] | undefined => {
  const container = indexGet(info, 99, 0, 0, 1)
  if (!Array.isArray(container)) return undefined

  const places: BusinessProfileRelatedPlace[] = []
  const seen = new Set<string>()

  for (const row of container) {
    const place = indexGet(row, 1)
    if (!Array.isArray(place)) continue

    const name = toString(place[11])
    if (!name) continue

    const key = name.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)

    const lat = toNumber(indexGet(place, 9, 2))
    const lng = toNumber(indexGet(place, 9, 3))
    const categories = Array.isArray(place[13])
      ? place[13].map(toString).filter((category): category is string => Boolean(category))
      : undefined
    const imageUrl = cleanURL(toString(indexGet(place, 37, 0, 0, 6, 0)))
    const ratingValue = toNumber(indexGet(place, 4, 7))
    const ratingCount = toNumber(indexGet(place, 4, 8))

    places.push({
      address: toString(place[39]) ?? toString(place[2]),
      categories: categories?.length ? categories : undefined,
      coordinates: lat !== undefined && lng !== undefined ? { lat, lng } : undefined,
      imageUrl: imageUrl && isImageURL(imageUrl) ? imageUrl : undefined,
      name,
      rating:
        ratingValue !== undefined || ratingCount !== undefined
          ? {
              count: ratingCount,
              value: ratingValue,
            }
          : undefined,
    })
  }

  return places.length ? places : undefined
}

export const parseBusinessProfilePayload = (rawText: string): Partial<BusinessProfileSyncData> => {
  const jdata = parseWrappedGoogleResponse(rawText)
  const info = getBestInfo(jdata)
  if (!info) return {}

  const deepFallbacks = parseDeepFallbacks(info)
  const name = toString(indexGet(info, 11))
  const address = toString(indexGet(info, 2))
  const addressComponents = parseAddressComponents(info)
  const categories = parseCategories(info)
  const phone = parsePhone(info) ?? deepFallbacks.phone
  const website = parseWebsite(info)
  const menuUrl = parseMenuUrl(info)
  const appointmentUrl = parseAppointmentUrl(info)
  const coordinates = parseCoordinates(info)
  const hours = parseHours(info)
  const { amenities, services } = parseAttributeGroups(info)
  const photos = parsePhotos(info)
  const relatedPlaces = parseRelatedPlaces(info)
  const reviews = parseReviews(info)
  const ratingValue = toNumber(indexGet(info, 4, 7))
  const ratingCount = toNumber(indexGet(info, 4, 8))
  const priceLevel = toString(indexGet(info, 4, 10)) ?? toString(indexGet(info, 4, 9))
  const popularity = indexGet(info, 84, 0)
  const currentPopularity = toNumber(indexGet(info, 84, 7, 1))
  const timeSpent = parseTimeSpent(indexGet(info, 117, 0))
  const { waitTimes, weekly } = parsePopularityForWeek(popularity)
  const popularTimes =
    weekly || waitTimes || currentPopularity !== undefined || timeSpent
      ? {
          currentPopularity,
          timeSpent,
          waitTimes,
          weekly,
        }
      : undefined

  return {
    amenities,
    contact:
      appointmentUrl || menuUrl || phone || website
        ? {
            appointmentUrl,
            menuUrl,
            phone,
            website,
          }
        : undefined,
    hours,
    identity:
      name || categories
        ? {
            categories,
            name,
            ownerName: toString(indexGet(info, 57, 1)),
            profileImageUrl: cleanURL(toString(indexGet(info, 122, 0, 1))),
          }
        : undefined,
    location:
      address || coordinates
        ? {
            address,
            ...addressComponents,
            coordinates,
          }
        : undefined,
    menus: menuUrl ? [{ name: 'Menu', url: menuUrl }] : undefined,
    photos,
    popularTimes,
    rating:
      ratingValue !== undefined || ratingCount !== undefined
        ? {
            count: ratingCount,
            priceLevel,
            value: ratingValue,
          }
        : undefined,
    relatedPlaces,
    services,
    reviews,
  }
}

export const parsePopularTimesPayload = (rawText: string): BusinessProfilePopularTimes | undefined =>
  parseBusinessProfilePayload(rawText).popularTimes
