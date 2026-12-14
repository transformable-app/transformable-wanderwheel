import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

import { afterEach, describe, expect, it, vi } from 'vitest'

import { normalizeBusinessProfile } from '@/utilities/businessProfileSync/normalizeBusinessProfile'
import {
  buildGoogleMapsPhotosUrl,
  getGoogleMapsPhotoPaneTargetCount,
  mergeStructuredProfile,
} from '@/utilities/businessProfileSync/fetchBusinessProfile'
import {
  makeReviewSyncKey,
  mapBusinessProfileBlocks,
  mergeBusinessProfileBlocks,
} from '@/utilities/businessProfileSync/mapBusinessProfileBlocks'
import { lexicalParagraph } from '@/utilities/lexicalParagraph'
import {
  parseBusinessProfilePayload,
  parsePopularTimesPayload,
} from '@/utilities/businessProfileSync/parsePopularTimesPayload'
import { parseBusinessProfile } from '@/utilities/businessProfileSync/parseBusinessProfile'
import {
  parseGooglePhotoMaxSide,
  upgradeSmallGooglePhotoUrl,
  upgradeSmallGooglePhotosInSyncData,
} from '@/utilities/businessProfileSync/upgradeGooglePhotoUrls'
import {
  buildGoogleMapsPlaceUrl,
  resolveGooglePlaceIdForBusinessProfile,
} from '@/utilities/businessProfileSync/resolveGooglePlaceId'
import {
  parseBusinessProfileScrapeRequestDelayMs,
  parseBusinessProfileSyncEnabled,
} from '@/utilities/businessProfileSync/env'
import { syncBusinessProfilesTask } from '@/jobs/syncBusinessProfiles'

const fixturePath = resolve(process.cwd(), 'docs/google-business-profile-example.html')
const originalGoogleMapsAPIKey = process.env.GOOGLE_MAPS_API_KEY

describe('business profile sync env', () => {
  it('only enables scheduled sync for true-ish Docker env values', () => {
    expect(parseBusinessProfileSyncEnabled('true')).toBe(true)
    expect(parseBusinessProfileSyncEnabled('TRUE')).toBe(true)
    expect(parseBusinessProfileSyncEnabled(' 1 ')).toBe(true)
    expect(parseBusinessProfileSyncEnabled('yes')).toBe(true)
    expect(parseBusinessProfileSyncEnabled('on')).toBe(true)

    expect(parseBusinessProfileSyncEnabled(undefined)).toBe(false)
    expect(parseBusinessProfileSyncEnabled('')).toBe(false)
    expect(parseBusinessProfileSyncEnabled('false')).toBe(false)
    expect(parseBusinessProfileSyncEnabled('0')).toBe(false)
    expect(parseBusinessProfileSyncEnabled('no')).toBe(false)
  })

  it('normalizes scrape request delay overrides', () => {
    expect(parseBusinessProfileScrapeRequestDelayMs('30000')).toBe(30000)
    expect(parseBusinessProfileScrapeRequestDelayMs(1500.4)).toBe(1500)
    expect(parseBusinessProfileScrapeRequestDelayMs('0')).toBe(0)
    expect(parseBusinessProfileScrapeRequestDelayMs('-500')).toBe(0)

    expect(parseBusinessProfileScrapeRequestDelayMs('')).toBeUndefined()
    expect(parseBusinessProfileScrapeRequestDelayMs('abc')).toBeUndefined()
    expect(parseBusinessProfileScrapeRequestDelayMs(undefined)).toBeUndefined()
  })

  it('does not queue scheduled sync jobs when sync is disabled by env', async () => {
    const originalBusinessProfileSyncEnabled = process.env.BUSINESS_PROFILE_SYNC_ENABLED
    process.env.BUSINESS_PROFILE_SYNC_ENABLED = 'false'

    const beforeSchedule = syncBusinessProfilesTask.schedule?.[0]?.hooks?.beforeSchedule
    try {
      const result = await beforeSchedule?.({
        defaultBeforeSchedule: vi.fn(),
        jobStats: null,
        queueable: {
          scheduleConfig: syncBusinessProfilesTask.schedule![0]!,
          taskConfig: syncBusinessProfilesTask,
        },
        req: {
          payload: {
            findGlobal: async () => ({ businessProfileSync: { enabledOverride: 'env' } }),
          },
        },
      } as never)

      expect(result).toEqual({
        input: {},
        shouldSchedule: false,
        waitUntil: undefined,
      })
    } finally {
      process.env.BUSINESS_PROFILE_SYNC_ENABLED = originalBusinessProfileSyncEnabled
    }
  })

  it('preserves Payload schedule waitUntil when scheduled sync is enabled', async () => {
    const originalBusinessProfileSyncEnabled = process.env.BUSINESS_PROFILE_SYNC_ENABLED
    process.env.BUSINESS_PROFILE_SYNC_ENABLED = 'true'

    const waitUntil = new Date('2026-05-13T12:15:00.000Z')
    const defaultBeforeSchedule = vi.fn(async () => ({
      input: {},
      shouldSchedule: true,
      waitUntil,
    }))

    const beforeSchedule = syncBusinessProfilesTask.schedule?.[0]?.hooks?.beforeSchedule
    try {
      const result = await beforeSchedule?.({
        defaultBeforeSchedule,
        jobStats: null,
        queueable: {
          scheduleConfig: syncBusinessProfilesTask.schedule![0]!,
          taskConfig: syncBusinessProfilesTask,
          waitUntil,
        },
        req: {
          payload: {
            findGlobal: async () => ({ businessProfileSync: { enabledOverride: 'env' } }),
          },
        },
      } as never)

      expect(defaultBeforeSchedule).toHaveBeenCalledOnce()
      expect(result).toEqual({
        input: {},
        shouldSchedule: true,
        waitUntil,
      })
    } finally {
      process.env.BUSINESS_PROFILE_SYNC_ENABLED = originalBusinessProfileSyncEnabled
    }
  })
})

describe('business profile parsing', () => {
  afterEach(() => {
    process.env.GOOGLE_MAPS_API_KEY = originalGoogleMapsAPIKey
    vi.unstubAllGlobals()
  })

  const rawText = readFileSync(fixturePath, 'utf8')

  it('extracts hydrated Google Maps profile fields from the example HTML', () => {
    const parsed = parseBusinessProfile({
      maxPhotos: 4,
      maxReviews: 3,
      rawText,
    })

    expect(parsed.identity?.name).toBe('Sedona Taphouse and Brewery')
    expect(parsed.rating?.value).toBe(4.5)
    expect(parsed.rating?.count).toBe(256)
    expect(parsed.rating?.distribution).toEqual({
      '1': 15,
      '2': 8,
      '3': 10,
      '4': 24,
      '5': 199,
    })
    expect(parsed.location?.address).toBe('106 Squire Dr, Newtown Square, PA 19073')
    expect(parsed.contact?.website).toBe(
      'https://sedonataphouse.com/locations/newtown-square-pa/',
    )
    expect(parsed.contact?.menuUrl).toBe('https://sedonataphouse.com/menu/')
    expect(parsed.contact?.phone).toBe('(484) 420-6284')
    expect(parsed.hours?.openNow).toBe(false)
    expect(parsed.hours?.nextOpen).toBe('11 AM Sat')
    expect(parsed.hours?.status).toBe('Closed · Opens 11 AM Sat · See more hours')
    expect(parsed.hours?.regular).toEqual(['Closed · Opens 11 AM Sat · See more hours'])
    expect(parsed.menus).toEqual([
      {
        name: 'Menu',
        url: 'https://sedonataphouse.com/menu/',
      },
    ])
    expect(parsed.popularTimes?.weekly).toHaveLength(7)
    expect(parsed.popularTimes?.weekly?.[4]?.name).toBe('Friday')
    expect(parsed.popularTimes?.weekly?.[4]?.data[16]).toBe(54)
    expect(parsed.popularTimes?.weekly?.[5]?.name).toBe('Saturday')
    expect(parsed.popularTimes?.weekly?.[5]?.data[18]).toBe(100)
    expect(parsed.popularTimes?.weekly?.[6]?.name).toBe('Sunday')
    expect(parsed.popularTimes?.weekly?.[6]?.data[17]).toBe(58)
    expect(parsed.photos).toHaveLength(4)
    expect(parsed.photos?.every((photo) => photo.imageUrl)).toBe(true)
    expect(parsed.reviews).toHaveLength(3)
    expect(parsed.services?.map((service) => service.name)).toContain('shrimp tacos')
  })

  it('normalizes parsed fields into the sync data contract', () => {
    const normalized = normalizeBusinessProfile({
      maxPhotos: 2,
      maxReviews: 2,
      rawText,
      sourceUrl: 'https://maps.google.com/example',
    })

    expect(normalized.identity?.name).toBe('Sedona Taphouse and Brewery')
    expect(normalized.location?.mapsUrl).toBe('https://maps.google.com/example')
    expect(normalized.location?.address).toBe('106 Squire Dr, Newtown Square, PA 19073')
    expect(normalized.contact?.website).toBe(
      'https://sedonataphouse.com/locations/newtown-square-pa/',
    )
    expect(normalized.contact?.menuUrl).toBe('https://sedonataphouse.com/menu/')
    expect(normalized.rating?.value).toBe(4.5)
    expect(normalized.menus?.[0]?.url).toBe('https://sedonataphouse.com/menu/')
    expect(normalized.photos).toHaveLength(2)
    expect(normalized.reviews).toHaveLength(2)
  })

  it('infers restaurant menu URLs from the profile website when Google omits menu hrefs', () => {
    const normalized = normalizeBusinessProfile({
      rawText: `<script type="application/ld+json">${JSON.stringify({
        '@type': ['LocalBusiness', 'Restaurant', 'restaurant'],
        name: 'Example Restaurant',
        url: 'https://example.com/locations/newtown-square-pa/',
      })}</script>`,
      sourceUrl: 'https://maps.google.com/example',
    })

    expect(normalized.identity?.categories).toEqual(['Restaurant'])
    expect(normalized.contact?.website).toBe('https://example.com/locations/newtown-square-pa/')
    expect(normalized.contact?.menuUrl).toBe('https://example.com/menu/')
  })

  it('dedupes Google photo size variants and skips tiny thumbnails', () => {
    const parsed = parseBusinessProfile({
      rawText: `
        <button aria-label="Photo of Example"><img src="https://lh3.googleusercontent.com/gps-cs-s/photo-id=w408-h409-k-no"></button>
        <img src="https://lh3.googleusercontent.com/gps-cs-s/photo-id=w32-h32-p-k-no">
        <img decoding="async" src="https://lh3.googleusercontent.com/gps-cs-s/photo-id=w800-h600-k-no">
      `,
    })

    expect(parsed.photos).toEqual([
      {
        caption: 'Photo of Example',
        imageUrl: 'https://lh3.googleusercontent.com/gps-cs-s/photo-id=w408-h409-k-no',
        sourceUrl: 'https://lh3.googleusercontent.com/gps-cs-s/photo-id=w408-h409-k-no',
      },
    ])
  })

  it('parses max encoded side from Google usercontent URLs', () => {
    expect(
      parseGooglePhotoMaxSide(
        'https://lh3.googleusercontent.com/gps-cs-s/id=w348-h228-p-k-no',
      ),
    ).toBe(348)
    expect(parseGooglePhotoMaxSide('https://lh3.googleusercontent.com/x=s512-k-no')).toBe(512)
    expect(parseGooglePhotoMaxSide('https://example.com/image.jpg')).toBeUndefined()
  })

  it('upgrades small Google photo URLs so sync fetches a large render', () => {
    const small =
      'https://lh3.googleusercontent.com/gps-cs-s/abc=w348-h228-p-k-no'
    expect(upgradeSmallGooglePhotoUrl(small)).toBe(
      'https://lh3.googleusercontent.com/gps-cs-s/abc=s2048',
    )

    const large =
      'https://lh3.googleusercontent.com/gps-cs-s/abc=w1200-h900-p-k-no'
    expect(upgradeSmallGooglePhotoUrl(large)).toBe(large)

    expect(upgradeSmallGooglePhotoUrl('https://cdn.example.com/p.jpg')).toBe(
      'https://cdn.example.com/p.jpg',
    )
  })

  it('upgrades photos on sync data objects', () => {
    const upgraded = upgradeSmallGooglePhotosInSyncData({
      fetchedAt: '2026-01-01T00:00:00.000Z',
      photos: [
        {
          caption: 'Hero',
          imageUrl: 'https://lh3.googleusercontent.com/gps-cs-s/x=w400-h300-k-no',
          sourceUrl: 'https://lh3.googleusercontent.com/gps-cs-s/x=w400-h300-k-no',
        },
      ],
    })

    expect(upgraded.photos?.[0]?.imageUrl?.endsWith('=s2048')).toBe(true)
  })

  it('keeps all discovered business photos when no max photo limit is set', () => {
    const normalized = normalizeBusinessProfile({
      rawText,
      sourceUrl: 'https://maps.google.com/example',
    })

    expect(normalized.photos?.length).toBeGreaterThan(4)
    expect(normalized.photos?.every((photo) => photo.imageUrl)).toBe(true)
  })

  it('keeps hydrated contact links when structured scraping omits them', () => {
    const merged = mergeStructuredProfile({
      normalized: {
        contact: {
          menuUrl: 'https://sedonataphouse.com/menu/',
          phone: '(484) 420-6284',
          website: 'https://sedonataphouse.com/locations/newtown-square-pa/',
        },
        fetchedAt: '2026-05-10T00:00:00.000Z',
        identity: { name: 'Sedona Taphouse and Brewery' },
        location: {
          address: '106 Squire Dr, Newtown Square, PA 19073',
          mapsUrl: 'https://maps.google.com/example',
        },
      },
      structured: {
        contact: {
          menuUrl: null as never,
          phone: '(484) 420-6284',
        },
        identity: {
          name: 'Sedona Taphouse and Brewery',
        },
      },
    })

    expect(merged.contact?.website).toBe(
      'https://sedonataphouse.com/locations/newtown-square-pa/',
    )
    expect(merged.contact?.menuUrl).toBe('https://sedonataphouse.com/menu/')
    expect(merged.contact?.phone).toBe('(484) 420-6284')
  })

  it('keeps structured amenities and services in the merged profile', () => {
    const merged = mergeStructuredProfile({
      normalized: {
        amenities: ['Bar onsite'],
        fetchedAt: '2026-05-10T00:00:00.000Z',
        reviews: [
          {
            author: 'Existing Reviewer',
            publishedAt: '1 year ago',
            rating: 5,
            text: 'Existing review text.',
          },
        ],
        services: [
          { description: 'Mentioned in reviews', name: 'shrimp tacos' },
          { description: 'Service options', name: 'Dine-in' },
        ],
      },
      structured: {
        amenities: ['bar onsite', 'Free Wi-Fi'],
        reviews: [
          {
            author: 'Existing Reviewer',
            publishedAt: '1 year ago',
            rating: 5,
            text: 'Existing review text.',
          },
          {
            author: 'Structured Reviewer',
            publishedAt: '4 months ago',
            rating: 4,
            text: 'Structured review text.',
          },
        ],
        services: [
          { description: 'Service options', name: 'Dine-in' },
          { description: 'Service options', name: 'Takeout' },
          { description: 'Offerings', name: 'Great beer selection' },
        ],
      },
    })

    expect(merged.amenities).toEqual(['Bar onsite', 'Free Wi-Fi'])
    expect(merged.reviews).toEqual([
      {
        author: 'Existing Reviewer',
        publishedAt: '1 year ago',
        rating: 5,
        text: 'Existing review text.',
      },
      {
        author: 'Structured Reviewer',
        publishedAt: '4 months ago',
        rating: 4,
        text: 'Structured review text.',
      },
    ])
    expect(merged.services).toEqual([
      { description: 'Mentioned in reviews', name: 'shrimp tacos' },
      { description: 'Service options', name: 'Dine-in' },
      { description: 'Service options', name: 'Takeout' },
      { description: 'Offerings', name: 'Great beer selection' },
    ])
  })

  it('infers a menu URL from the website when Google exposes a menu control without a href', () => {
    const parsed = parseBusinessProfile({
      rawText:
        '<a href="https://example.com/location/" data-tooltip="Open website">Website</a><button aria-label="Open menu link">Menu</button>',
    })

    expect(parsed.contact?.website).toBe('https://example.com/location/')
    expect(parsed.contact?.menuUrl).toBe('https://example.com/menu/')
    expect(parsed.menus).toEqual([{ name: 'Menu', url: 'https://example.com/menu/' }])
  })

  it('keeps richer hydrated photos when structured scraping returns only a gallery CTA', () => {
    const merged = mergeStructuredProfile({
      normalized: {
        fetchedAt: '2026-05-10T00:00:00.000Z',
        photos: [
          { imageUrl: 'https://example.com/photo-1.jpg', sourceUrl: 'https://example.com/photo-1.jpg' },
          { imageUrl: 'https://example.com/photo-2.jpg', sourceUrl: 'https://example.com/photo-2.jpg' },
        ],
      },
      structured: {
        photos: [
          {
            caption: 'See all 234 photos in the app',
            imageUrl: 'https://example.com/cta.jpg',
            sourceUrl: 'https://example.com/cta.jpg',
          },
        ],
      },
    })

    expect(merged.photos).toEqual([
      { imageUrl: 'https://example.com/photo-1.jpg', sourceUrl: 'https://example.com/photo-1.jpg' },
      { imageUrl: 'https://example.com/photo-2.jpg', sourceUrl: 'https://example.com/photo-2.jpg' },
    ])
  })

  it('keeps a real primary photo over a same-count gallery CTA', () => {
    const merged = mergeStructuredProfile({
      normalized: {
        fetchedAt: '2026-05-10T00:00:00.000Z',
        photos: [
          {
            caption: 'Photo of Sedona Taphouse and Brewery',
            imageUrl: 'https://example.com/hero.jpg',
            sourceUrl: 'https://example.com/hero.jpg',
          },
        ],
      },
      structured: {
        photos: [
          {
            caption: 'See all 234 photos in the app',
            imageUrl: 'https://example.com/gallery.jpg',
            sourceUrl: 'https://example.com/gallery.jpg',
          },
        ],
      },
    })

    expect(merged.photos).toEqual([
      {
        caption: 'Photo of Sedona Taphouse and Brewery',
        imageUrl: 'https://example.com/hero.jpg',
        sourceUrl: 'https://example.com/hero.jpg',
      },
    ])
  })

  it('targets the dedicated Google Maps photo pane only when the profile advertises more photos', () => {
    const rawText = 'See all 234 photos in the app 0x89cea2e2e384c9a1:0x7a29f2712109ba89'

    expect(getGoogleMapsPhotoPaneTargetCount({ maxPhotos: 12, rawText })).toBe(12)
    expect(getGoogleMapsPhotoPaneTargetCount({ maxPhotos: 0, rawText })).toBe(0)
    expect(getGoogleMapsPhotoPaneTargetCount({ rawText: 'No photo gallery here' })).toBeUndefined()
    expect(buildGoogleMapsPhotosUrl(rawText)).toBe(
      'https://www.google.com/maps/place//data=!4m3!3m2!1s0x89cea2e2e384c9a1:0x7a29f2712109ba89!10e5',
    )
  })

  it('does not use ad control text as the business name', () => {
    const parsed = parseBusinessProfile({
      rawText:
        '<html><head><title>Real Place Name - Google Maps</title></head><body><h1>Why this ad?</h1><button aria-label="Why this ad?"></button></body></html>',
    })

    expect(parsed.identity?.name).toBe('Real Place Name')
  })

  it('extracts popular times from the Google Maps wrapped payload shape', () => {
    const info: unknown[] = []
    info[2] = '106 Squire Dr, Newtown Square, PA 19073'
    info[4] = []
    ;(info[4] as unknown[])[7] = 4.7
    ;(info[4] as unknown[])[8] = 321
    ;(info[4] as unknown[])[10] = 'Moderately expensive'
    info[7] = ['https://example.com']
    info[38] = [
      '/url?q=https://example.com/menu&opi=79508299&sa=U&ved=test',
      'example.com',
    ]
    info[9] = [null, null, 39.9875036, -75.4080992]
    info[11] = 'Structured Place Name'
    info[13] = ['Restaurant', 'American restaurant', 'Bar']
    info[76] = [['restaurant']]
    info[34] = [
      null,
      [
        ['Monday', ['9 AM-5 PM']],
        ['Tuesday', ['10 AM-6 PM']],
      ],
      null,
      null,
      [null, null, null, null, 'Open now'],
    ]
    info[178] = [[ '(484) 420-6284' ]]
    info[84] = [
      [
        [
          1,
          [
            [9, 25],
            [10, 50],
            [11, 75],
          ],
        ],
      ],
      null,
      null,
      null,
      null,
      null,
      null,
      [null, 42],
    ]
    info[117] = ['15 min to 1 hr']
    info[120] = [
      [
        'service_options',
        'Service options',
        [
          ['/geo/type/establishment_poi/serves_dine_in', 'Dine-in', [1, [[1, 'Dine-in']]]],
          ['/geo/type/establishment_poi/has_takeout', 'Takeout', [1, [[1, 'Takeout']]]],
          ['/geo/type/establishment_poi/has_delivery', 'Delivery', [1, [[0, 'No delivery']]]],
        ],
      ],
      [
        'amenities',
        'Amenities',
        [
          ['/geo/type/establishment_poi/has_bar_onsite', 'Bar onsite', [1, [[1, 'Bar onsite']]]],
          [
            '/geo/type/establishment_poi/wi_fi',
            'Wi-Fi',
            [2, null, null, ['/g/11g6nbss9b', 1, 'Free Wi-Fi', 'Free Wi-Fi']],
          ],
        ],
      ],
    ]
    info[37] = [
      [
        'photo-1',
        10,
        12,
        '',
        null,
        null,
        ['https://lh3.googleusercontent.com/gps-cs-s/business-photo=w392-h261-k-no', '234+ Photos'],
      ],
    ]
    info[52] = [
      [
        [
          [
            '/url?q=https://www.google.com/maps/contrib/123',
            'Courtney Greeley',
            'https://lh3.googleusercontent.com/a-/avatar=s120-c-rp-mo',
          ],
          '4 months ago',
          null,
          'Sedona Taphouse was a solid experience overall.',
          4,
        ],
      ],
    ]
    info[72] = [
      [
        'photo-2',
        10,
        12,
        '',
        null,
        null,
        [
          'https://lh3.googleusercontent.com/gps-cs-s/real-business-photo=w86-h86-k-no',
          'Sedona Taphouse and Brewery',
        ],
        null,
        null,
        null,
        null,
        null,
        null,
        null,
        null,
        null,
        null,
        null,
        'Photo',
      ],
    ]
    info[75] = [
      [
        [
          1,
          null,
          [
            [
              ['tripleseat.com'],
              [
                null,
                null,
                [
                  'https://party-request.tripleseat.com/venues/example/',
                  ['/url?q=https://party-request.tripleseat.com/venues/example/'],
                ],
              ],
            ],
          ],
        ],
      ],
    ]
    info[57] = [null, 'Structured Place Name (Owner)']
    info[99] = [
      [
        [
          'People also search for',
          [
            [
              'related-1',
              [
                null,
                null,
                '1 Nearby Rd, Newtown Square, PA',
                null,
                [null, null, null, null, null, null, null, 4.1, 246],
                null,
                null,
                null,
                null,
                [null, null, 39.9848889, -75.3962472],
                null,
                'Ale House',
                null,
                ['Gastropub', 'American', 'Bar'],
                null,
                null,
                null,
                null,
                null,
                null,
                null,
                null,
                null,
                null,
                null,
                null,
                null,
                null,
                null,
                null,
                null,
                null,
                null,
                null,
                null,
                null,
                null,
                [
                  [
                    [
                      null,
                      null,
                      null,
                      null,
                      null,
                      null,
                      ['https://lh3.googleusercontent.com/gps-cs-s/related-photo=w156-h156-n-k-no'],
                    ],
                  ],
                ],
                null,
                null,
                '1 Nearby Rd, Newtown Square, PA',
              ],
            ],
          ],
        ],
      ],
    ]
    info[122] = [
      [
        'Structured Place Name',
        'https://lh4.googleusercontent.com/-owner-photo/photo.jpg',
      ],
    ]
    info[183] = [
      [
        [7, [['Structured Place Name'], ['106 Squire Dr'], ['Newtown Square, PA 19073']]],
      ],
      [null, '106 Squire Dr', '106 Squire Dr', 'Newtown Square', '19073', 'Pennsylvania', 'US'],
      [null, ['87F6XHQR+2Q']],
    ]

    const row: unknown[] = []
    row[14] = info
    const jdata = [[null, [row]]]
    const rawText = JSON.stringify({ d: `xxxx${JSON.stringify(jdata)}` })

    const popularTimes = parsePopularTimesPayload(rawText)
    const profile = parseBusinessProfilePayload(rawText)

    expect(popularTimes?.currentPopularity).toBe(42)
    expect(popularTimes?.timeSpent).toEqual([15, 60])
    expect(popularTimes?.weekly?.[0]?.name).toBe('Monday')
    expect(popularTimes?.weekly?.[0]?.data[10]).toBe(50)
    expect(profile.identity?.name).toBe('Structured Place Name')
    expect(profile.identity).toEqual({
      categories: ['Restaurant', 'American restaurant', 'Bar'],
      name: 'Structured Place Name',
      ownerName: 'Structured Place Name (Owner)',
      profileImageUrl: 'https://lh4.googleusercontent.com/-owner-photo/photo.jpg',
    })
    expect(profile.rating).toEqual({ count: 321, priceLevel: 'Moderately expensive', value: 4.7 })
    expect(profile.location).toEqual({
      address: '106 Squire Dr, Newtown Square, PA 19073',
      addressLines: ['Structured Place Name', '106 Squire Dr', 'Newtown Square, PA 19073'],
      city: 'Newtown Square',
      coordinates: { lat: 39.9875036, lng: -75.4080992 },
      country: 'US',
      plusCode: '87F6XHQR+2Q',
      postalCode: '19073',
      region: 'Pennsylvania',
    })
    expect(profile.contact).toEqual({
      appointmentUrl: 'https://party-request.tripleseat.com/venues/example/',
      menuUrl: 'https://example.com/menu',
      phone: '(484) 420-6284',
      website: 'https://example.com',
    })
    expect(profile.menus).toEqual([{ name: 'Menu', url: 'https://example.com/menu' }])
    expect(profile.amenities).toEqual(['Bar onsite', 'Free Wi-Fi'])
    expect(profile.hours?.openNow).toBe(true)
    expect(profile.hours?.regular).toEqual(['Monday: 9 AM-5 PM', 'Tuesday: 10 AM-6 PM'])
    expect(profile.photos).toEqual([
      {
        caption: 'Sedona Taphouse and Brewery',
        imageUrl: 'https://lh3.googleusercontent.com/gps-cs-s/real-business-photo=w86-h86-k-no',
        sourceUrl: 'https://lh3.googleusercontent.com/gps-cs-s/real-business-photo=w86-h86-k-no',
      },
    ])
    expect(profile.reviews).toEqual([
      {
        author: 'Courtney Greeley',
        publishedAt: '4 months ago',
        rating: 4,
        text: 'Sedona Taphouse was a solid experience overall.',
      },
    ])
    expect(profile.relatedPlaces).toEqual([
      {
        address: '1 Nearby Rd, Newtown Square, PA',
        categories: ['Gastropub', 'American', 'Bar'],
        coordinates: { lat: 39.9848889, lng: -75.3962472 },
        imageUrl: 'https://lh3.googleusercontent.com/gps-cs-s/related-photo=w156-h156-n-k-no',
        name: 'Ale House',
        rating: { count: 246, value: 4.1 },
      },
    ])
    expect(profile.services).toEqual([
      { description: 'Service options', name: 'Dine-in' },
      { description: 'Service options', name: 'Takeout' },
    ])
  })

  it('extracts full hours rows from logged Google raw payload text', () => {
    const info: unknown[] = []
    info[11] = 'Structured Place Name'
    info[34] = [null, null, null, null, [null, null, null, null, 'Closed · Opens 11 AM Mon']]
    info[200] = [
      ['Sunday', 7, [2026, 5, 10], [['10:30 AM-9 PM', [[10, 30], [21]]]], 0, 1],
      ['Monday', 1, [2026, 5, 11], [['11 AM-10 PM', [[11], [22]]]], 0, 1],
    ]

    const row: unknown[] = []
    row[14] = info
    const jdata = [[null, [row]]]
    const rawText = JSON.stringify({ d: `xxxx${JSON.stringify(jdata)}` })
    const profile = parseBusinessProfilePayload(rawText)

    expect(profile.hours?.nextOpen).toBe('11 AM Mon')
    expect(profile.hours?.regular).toEqual([
      'Sunday: 10:30 AM-9 PM',
      'Monday: 11 AM-10 PM',
    ])
  })

  it('resolves a Google Place ID through Places Text Search', async () => {
    process.env.GOOGLE_MAPS_API_KEY = 'test-google-key'
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        places: [{ name: 'places/ChIJkd05alWjzokRgxrPR7QYXUk' }],
      }),
    })
    vi.stubGlobal('fetch', fetchMock)

    const placeId = await resolveGooglePlaceIdForBusinessProfile({
      googleMapsUrl: 'https://maps.google.com/?cid=123',
      name: 'Sedona Taphouse and Brewery',
    })

    expect(placeId).toBe('ChIJkd05alWjzokRgxrPR7QYXUk')
    expect(fetchMock).toHaveBeenCalledWith(
      'https://places.googleapis.com/v1/places:searchText',
      expect.objectContaining({
        headers: expect.objectContaining({
          'X-Goog-Api-Key': 'test-google-key',
          'X-Goog-FieldMask': 'places.id,places.name',
        }),
        method: 'POST',
      }),
    )
  })

  it('builds a stable Google Maps URL from a Place ID', () => {
    expect(
      buildGoogleMapsPlaceUrl({
        googlePlaceId: 'ChIJkd05alWjzokRgxrPR7QYXUk',
        query: 'Sedona Taphouse and Brewery',
      }),
    ).toBe(
      'https://www.google.com/maps/search/?api=1&query=Sedona%20Taphouse%20and%20Brewery&query_place_id=ChIJkd05alWjzokRgxrPR7QYXUk&hl=en',
    )
  })

  it('only maps a popular-times block when scraped values exist', () => {
    const emptyBlocks = mapBusinessProfileBlocks({
      data: {
        fetchedAt: '2026-05-10T00:00:00.000Z',
        identity: { name: 'Empty Popular Times' },
        popularTimes: { weekly: undefined },
      },
      profileID: 'profile-1',
    })
    const populatedBlocks = mapBusinessProfileBlocks({
      data: {
        fetchedAt: '2026-05-10T00:00:00.000Z',
        identity: { name: 'Populated Popular Times' },
        popularTimes: {
          weekly: [
            {
              data: Array.from({ length: 24 }, (_, hour) => (hour === 12 ? 72 : 0)),
              name: 'Monday',
            },
          ],
        },
      },
      profileID: 'profile-1',
    })

    expect(emptyBlocks.map((block) => block.blockType)).not.toContain('businessPopularTimes')
    expect(populatedBlocks.map((block) => block.blockType)).toContain('businessPopularTimes')
  })

  it('filters reviews by block minimumRating and preserves show flags on merge', () => {
    const reviewHigh = { author: 'Sam', publishedAt: '2026-01-01', rating: 5, text: 'Excellent' }
    const reviewLow = { author: 'Pat', publishedAt: '2026-01-02', rating: 2, text: 'Poor' }
    const reviewWithUnknownRating = { text: 'Great service, with no rating returned by Google.' }
    const data = {
      fetchedAt: '2026-05-10T00:00:00.000Z',
      identity: { name: 'Spot' },
      rating: { count: 2, value: 3.5 },
      reviews: [reviewHigh, reviewLow, reviewWithUnknownRating],
    }
    const keyHigh = makeReviewSyncKey(reviewHigh)

    const replacement = mapBusinessProfileBlocks({
      data,
      existingBlocks: [
        {
          blockType: 'businessReviews',
          minimumRating: 4,
          sync: { lastSyncedAt: '2026-01-01', profile: 'p1' },
        },
      ],
      profileID: 'p1',
    })
    const revBlock = replacement.find((b) => b.blockType === 'businessReviews')
    expect(revBlock?.minimumRating).toBe(4)
    expect(revBlock?.items).toHaveLength(2)
    expect(revBlock?.items?.[0]?.label).toBe('Sam')
    expect(revBlock?.items?.[0]?.reviewKey).toBe(keyHigh)
    expect(revBlock?.items?.[1]).toMatchObject({
      description: reviewWithUnknownRating.text,
      label: 'Review 2',
    })

    const merged = mergeBusinessProfileBlocks({
      existingBlocks: [
        {
          blockType: 'businessReviews',
          items: [
            {
              description: 'Excellent',
              label: 'Sam',
              reviewKey: keyHigh,
              show: false,
              value: '5 stars',
            },
          ],
          minimumRating: 4,
          sync: { profile: 'p1' },
        },
      ],
      profileID: 'p1',
      replacementBlocks: replacement,
    })
    const after = merged.find(
      (b): b is { blockType: string; items?: { reviewKey?: string; show?: boolean }[] } =>
        Boolean(b && typeof b === 'object' && (b as { blockType?: string }).blockType === 'businessReviews'),
    )
    expect(after?.items?.[0]?.show).toBe(false)
    expect(after?.items?.[0]?.reviewKey).toBe(keyHigh)
  })

  it('preserves existing review items when a sync only returns aggregate rating data', () => {
    const existingReview = {
      description: 'Still the review we want to keep',
      label: 'Existing Reviewer',
      reviewKey: 'existing-review-key',
      show: false,
      value: '5 stars',
    }
    const replacement = mapBusinessProfileBlocks({
      data: {
        fetchedAt: '2026-05-10T00:00:00.000Z',
        identity: { name: 'Spot' },
        rating: { count: 100, value: 4.8 },
      },
      existingBlocks: [
        {
          blockType: 'businessReviews',
          items: [existingReview],
          minimumRating: 4,
          sync: { lastSyncedAt: '2026-01-01', profile: 'p1' },
        },
      ],
      profileID: 'p1',
    })

    const merged = mergeBusinessProfileBlocks({
      existingBlocks: [
        {
          blockType: 'businessReviews',
          heading: 'Customer stories',
          items: [existingReview],
          minimumRating: 4,
          sync: { profile: 'p1' },
        },
      ],
      profileID: 'p1',
      replacementBlocks: replacement,
    })
    const after = merged.find(
      (b): b is { blockType: string; heading?: string; items?: typeof existingReview[] } =>
        Boolean(b && typeof b === 'object' && (b as { blockType?: string }).blockType === 'businessReviews'),
    )

    expect(after?.heading).toBe('Customer stories')
    expect(after?.items).toEqual([existingReview])
  })

  it('maps structured profile details into business blocks without exposing raw map URLs as text', () => {
    const blocks = mapBusinessProfileBlocks({
      data: {
        contact: {
          appointmentUrl: 'https://example.com/book',
          menuUrl: 'https://example.com/menu',
          phone: '(484) 420-6284',
          website: 'https://example.com',
        },
        fetchedAt: '2026-05-10T00:00:00.000Z',
        hours: {
          openNow: true,
          regular: ['Monday: 9 AM-5 PM', 'Tuesday: 10 AM-6 PM'],
        },
        identity: {
          categories: ['Restaurant'],
          description: 'Award-winning fare in a relaxed atmosphere.',
          name: 'Structured Place Name',
        },
        menus: [
          {
            imageUrl: 'https://example.com/menu.jpg',
            name: 'Dinner menu',
            url: 'https://example.com/menu',
          },
        ],
        photos: [
          {
            caption: 'Dining room',
            imageUrl: 'https://example.com/photo.jpg',
            sourceUrl: 'https://example.com/photo.jpg',
          },
        ],
        location: {
          address: '106 Squire Dr, Newtown Square, PA 19073',
          coordinates: { lat: 39.9875036, lng: -75.4080992 },
          mapsUrl: 'https://maps.google.com/example',
        },
        popularTimes: {
          currentPopularity: 42,
          timeSpent: [15, 60],
        },
        rating: {
          count: 321,
          value: 4.7,
        },
      },
      profileID: 'profile-1',
    })

    const info = blocks.find((block) => block.blockType === 'businessInfo')
    const map = blocks.find((block) => block.blockType === 'businessMap')
    const photos = blocks.find((block) => block.blockType === 'businessPhotos')
    const popularTimes = blocks.find((block) => block.blockType === 'businessPopularTimes')
    const services = blocks.find((block) => block.blockType === 'businessServices')
    const updates = blocks.find(
      (block) => (block as { blockType?: string }).blockType === 'businessUpdates',
    )

    expect(info?.typicalVisit).toEqual(
      expect.objectContaining({ show: true, value: '15-60 min' }),
    )
    expect(info?.menu).toEqual(
      expect.objectContaining({
        show: true,
        linkText: 'View menu',
        url: 'https://example.com/menu',
      }),
    )
    expect(info?.aboutBusiness).toEqual(
      lexicalParagraph('Award-winning fare in a relaxed atmosphere.'),
    )

    const textRows = info as
      | Record<string, { value?: string } | undefined>
      | undefined
    const infoTextDump = [
      textRows?.name?.value,
      textRows?.categories?.value,
      textRows?.rating?.value,
      textRows?.address?.value,
      textRows?.phone?.value,
      textRows?.typicalVisit?.value,
      textRows?.currentPopularity?.value,
      textRows?.openNow?.value,
    ]
      .filter(Boolean)
      .join('\n')
    expect(infoTextDump).not.toContain('https://maps.google.com/example')
    expect(photos?.items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          imageUrl: 'https://example.com/photo.jpg',
          label: 'Dining room',
          photoKey: expect.any(String),
          show: true,
          url: 'https://example.com/photo.jpg',
        }),
      ]),
    )
    expect(photos?.maxPhotosToScrape).toBe(12)
    expect(services?.items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          imageUrl: 'https://example.com/menu.jpg',
          label: 'Dinner menu',
          serviceItemKey: expect.any(String),
          serviceTab: 'menu',
          show: true,
          url: 'https://example.com/menu',
          value: 'View menu',
        }),
      ]),
    )
    expect(updates).toBeUndefined()
    expect(map?.items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ label: 'Address' }),
        expect.objectContaining({ label: 'Open in Google Maps', value: 'Open map' }),
        expect.objectContaining({
          label: 'Get directions',
          url: 'https://www.google.com/maps/dir/?api=1&destination=106%20Squire%20Dr%2C%20Newtown%20Square%2C%20PA%2019073',
          value: 'Directions',
        }),
      ]),
    )
    expect(map?.items?.find((item) => item.label === 'Coordinates')).toBeUndefined()
    expect(popularTimes?.items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ label: 'Live busyness', value: '42% busy' }),
        expect.objectContaining({ label: 'Typical visit', value: '15-60 min' }),
      ]),
    )
  })

  it('preserves appearance, heading, and layoutSettings across merge for all business profile block types', () => {
    const editorSettings = {
      appearance: {
        useSiteDefaults: false,
        background: '#fff5d0',
        accent: '#F9600B',
      },
      layoutSettings: {
        variant: 'list',
        width: 'full',
        padding: 'lg',
        headingAlign: 'center',
      },
    }

    const replacementBlocks = mapBusinessProfileBlocks({
      data: {
        fetchedAt: '2026-05-10T00:00:00.000Z',
        identity: { name: 'Test Place', description: 'About us' },
        hours: { openNow: true, regular: ['Monday: 9 AM-5 PM'] },
        location: {
          address: '123 Main St',
          coordinates: { lat: 40, lng: -75 },
        },
        photos: [{ caption: 'Front', imageUrl: 'https://example.com/photo.jpg' }],
        reviews: [{ author: 'Alex', rating: 5, text: 'Great' }],
        services: [{ name: 'Wi-Fi', description: 'Free Wi-Fi' }],
      },
      profileID: 'p1',
    })

    const blockTypes = [
      'businessInfo',
      'businessHours',
      'businessMap',
      'businessPhotos',
      'businessPopularTimes',
      'businessQA',
      'businessReviews',
      'businessServices',
    ] as const

    const existingBlocks = blockTypes.map((blockType) => ({
      blockType,
      heading: 'Custom heading',
      sync: { profile: 'p1' },
      ...editorSettings,
    }))

    const merged = mergeBusinessProfileBlocks({
      existingBlocks,
      profileID: 'p1',
      replacementBlocks,
    })

    for (const blockType of blockTypes) {
      const block = merged.find(
        (entry): entry is Record<string, unknown> =>
          Boolean(entry && typeof entry === 'object' && (entry as { blockType?: string }).blockType === blockType),
      )
      expect(block?.appearance).toEqual(editorSettings.appearance)
      expect(block?.heading).toBe('Custom heading')
      expect(block?.layoutSettings).toEqual(editorSettings.layoutSettings)
    }
  })
})
