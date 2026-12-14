type GooglePlacesSearchTextResponse = {
  places?: GooglePlacesSearchTextPlace[]
}

type GooglePlacesSearchTextPlace = {
  id?: unknown
  name?: unknown
}

const GOOGLE_MAPS_SEARCH_PROTO =
  '!4m12!1m3!1d4005.9771522653964!2d-122.42072974863942!3d37.8077459796541!2m3!1f0!2f0!3f0!3m2!1i1125!2i976' +
  '!4f13.1!7i20!10b1!12m6!2m3!5m1!6e2!20e3!10b1!16b1!19m3!2m2!1i392!2i106!20m61!2m2!1i203!2i100!3m2!2i4!5b1' +
  '!6m6!1m2!1i86!2i86!1m2!1i408!2i200!7m46!1m3!1e1!2b0!3e3!1m3!1e2!2b1!3e2!1m3!1e2!2b0!3e3!1m3!1e3!2b0!3e3!' +
  '1m3!1e4!2b0!3e3!1m3!1e8!2b0!3e3!1m3!1e3!2b1!3e2!1m3!1e9!2b1!3e2!1m3!1e10!2b0!3e3!1m3!1e10!2b1!3e2!1m3!1e' +
  '10!2b0!3e4!2b1!4b1!9b0!22m6!1sa9fVWea_MsX8adX8j8AE%3A1!2zMWk6Mix0OjExODg3LGU6MSxwOmE5ZlZXZWFfTXNYOGFkWDh' +
  'qOEFFOjE!7e81!12e3!17sa9fVWea_MsX8adX8j8AE%3A564!18e15!24m15!2b1!5m4!2b1!3b1!5b1!6b1!10m1!8e3!17b1!24b1!' +
  '25b1!26b1!30m1!2b1!36b1!26m3!2m2!1i80!2i92!30m28!1m6!1m2!1i0!2i0!2m2!1i458!2i976!1m6!1m2!1i1075!2i0!2m2!' +
  '1i1125!2i976!1m6!1m2!1i0!2i0!2m2!1i1125!2i20!1m6!1m2!1i0!2i956!2m2!1i1125!2i976!37m1!1e81!42b1!47m0!49m1' +
  '!3b1'

const getGoogleMapsAPIKey = (): string => process.env.GOOGLE_MAPS_API_KEY?.trim() || ''

const getPlaceIdFromPlace = (place: GooglePlacesSearchTextPlace): string => {
  if (typeof place.id === 'string' && place.id.trim()) return place.id.trim()

  if (typeof place.name === 'string') {
    const match = place.name.match(/^places\/(.+)$/)
    return match?.[1]?.trim() || ''
  }

  return ''
}

export const buildGoogleMapsPlaceUrl = ({
  googlePlaceId,
  query,
}: {
  googlePlaceId: string
  query?: string
}): string => {
  const placeQuery = encodeURIComponent(query?.trim() || googlePlaceId)

  return `https://www.google.com/maps/search/?api=1&query=${placeQuery}&query_place_id=${encodeURIComponent(googlePlaceId)}&hl=en`
}

export const buildGoogleMapsSearchUrl = ({
  address,
  name,
}: {
  address?: string
  name: string
}): string => {
  const query = encodeURIComponent([name, address].filter(Boolean).join(' ').trim()).replaceAll(
    '%20',
    '+',
  )

  return [
    'https://www.google.com/search?',
    'tbm=map',
    'tch=1',
    'hl=en',
    `q=${query}`,
    `pb=${GOOGLE_MAPS_SEARCH_PROTO}`,
  ].join('&')
}

export const resolveGooglePlaceIdForBusinessProfile = async ({
  googleMapsUrl,
  name,
}: {
  googleMapsUrl?: string
  name: string
}): Promise<string | undefined> => {
  const apiKey = getGoogleMapsAPIKey()
  if (!apiKey) return undefined

  const textQuery = [name, googleMapsUrl].filter(Boolean).join(' ').trim()
  if (!textQuery) return undefined

  try {
    const response = await fetch('https://places.googleapis.com/v1/places:searchText', {
      body: JSON.stringify({
        languageCode: 'en',
        textQuery,
      }),
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': apiKey,
        'X-Goog-FieldMask': 'places.id,places.name',
      },
      method: 'POST',
      signal: AbortSignal.timeout(7000),
    })

    if (!response.ok) return undefined

    const payload = (await response.json()) as GooglePlacesSearchTextResponse
    const place = payload.places?.find((candidate) => Boolean(getPlaceIdFromPlace(candidate)))

    return place ? getPlaceIdFromPlace(place) : undefined
  } catch {
    return undefined
  }
}
