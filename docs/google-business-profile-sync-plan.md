# Business Profile Sync Plan

## Goal

Build a Payload-powered website that mostly uses editable `pages` and layout blocks, while scheduled jobs keep public business profile sections in sync from Google Maps. Editors should still be able to add non-synced content such as heroes, forms, custom CTAs, long-form content, and campaign sections without the sync job overwriting that work.

The closest local implementation pattern is `/Users/nicks/Projects/brunchvalley`, where Payload Jobs scrape Google Maps popular-times data through Firecrawl with an optional Google Maps cookie override. This project should reuse that operating model, but scrape and normalize the full public profile instead of only popular-times data.

## Existing Project Fit

This repo already has the right foundation:

- Payload pages are block-driven in `src/collections/Pages/index.ts`.
- Frontend block rendering is centralized in `src/blocks/RenderBlocks.tsx`.
- Payload Jobs access is already configured in `src/payload.config.ts`.
- Existing blocks can remain available for manually-authored website sections.

The missing pieces are profile-source data, synced profile blocks, scraper utilities, a merge strategy, and scheduled tasks.

## Naming Convention

Use neutral business-profile names for project-owned collections, blocks, jobs, utility modules, task slugs, and sync source values. Use Google only where a field or value specifically stores Google integration data.

Preferred names:

- Collection: `business-profiles`
- Blocks: `businessInfo`, `businessHours`, `businessPopularTimes`, `businessPhotos`, `businessReviews`, `businessServices`, `businessQA`, `businessMap`
- Utility module: `src/utilities/businessProfileSync/`
- Job file: `src/jobs/syncBusinessProfiles.ts`
- Task slug: `sync-business-profiles`
- Queue: `business-profiles`
- Env vars: `BUSINESS_PROFILE_*`

Allowed Google-specific names:

- `googleMapsUrl`
- `googlePlaceId`
- `googleCookie`
## Proposed Data Model

Add a `business-profiles` collection.

Recommended fields:

- `name`
- `slug`
- `page`, a relationship to `pages`
- `googleMapsUrl`
- `googlePlaceId`
- `enabled`
- `lastSyncedAt`
- `syncStatus`: `idle`, `success`, `failed`, `partial`
- `syncError`
- `syncTransport`: `firecrawl`, `direct`
- `rawProfile`, JSON snapshot of the latest normalized profile
- sync controls such as max photos and max reviews

This collection should own the sync status. The linked Payload page should own the public layout.

When a `business-profiles` document is created without a linked page, an `afterChange` hook should create a draft `pages` document automatically. The initial page should use `hero.type: 'none'`, a unique slug based on the business name, and synced business blocks generated from the current normalized snapshot. If no snapshot exists yet, seed the page from the profile name and Google Maps URL so the scheduled sync can replace the block content later.

## Synced Blocks

Add dedicated neutral synced blocks for each public section that should stay synchronized:

- `businessInfo`: business name, category, rating, review count, address, phone, website, map link
- `businessHours`: regular hours, special hours, open/closed status
- `businessPopularTimes`: current popularity, weekly matrix, wait times, time spent
- `businessPhotos`: synced profile photos and captions/source metadata
- `businessReviews`: rating summary, review count, selected excerpts, review CTA
- `businessServices`: services, amenities, offerings, accessibility, payment options
- `businessQA`: public questions and answers when available
- `businessMap`: embedded map or directions CTA

Keep existing non-synced blocks available. Hero, form, content, gallery, CTA, FAQ, pricing, team, testimonials, and other manual blocks should not be touched by the sync job.

Each synced block should include metadata so the job can identify ownership:

```ts
sync: {
  source: 'business-profile',
  profile: string,
  lastSyncedAt: string,
}
```

The metadata can be hidden from normal editors unless there is a need to expose troubleshooting fields.

## Scraper Utilities

Create a dedicated utility module:

```txt
src/utilities/businessProfileSync/
  buildBusinessProfileUrl.ts
  fetchBusinessProfile.ts
  fetchViaFirecrawl.ts
  getBusinessProfileSyncOverrides.ts
  normalizeBusinessProfile.ts
  parseBusinessProfile.ts
  mapBusinessProfileBlocks.ts
  types.ts
```

Use Firecrawl as the default transport because Google Maps profile pages depend heavily on hydrated client output. The Firecrawl request should support:

- `FIRECRAWL_BASE_URL`
- `FIRECRAWL_API_KEY`
- `BUSINESS_PROFILE_GOOGLE_COOKIE`
- region/language settings such as US and `en-US`

The parser should return raw extracted data. A separate normalizer should convert that into a stable project-owned shape:

```ts
type BusinessProfileSyncData = {
  identity: {
    name?: string
    categories?: string[]
    description?: string
  }
  contact: {
    phone?: string
    website?: string
    appointmentUrl?: string
  }
  location: {
    address?: string
    coordinates?: { lat: number; lng: number }
    mapsUrl?: string
  }
  hours: {
    regular?: unknown[]
    special?: unknown[]
    openNow?: boolean
  }
  rating: {
    value?: number
    count?: number
    distribution?: Record<string, number>
  }
  reviews: BusinessProfileReview[]
  photos: BusinessProfilePhoto[]
  popularTimes?: BusinessProfilePopularTimes
  services?: BusinessProfileService[]
  amenities?: string[]
  questions?: BusinessProfileQuestion[]
  fetchedAt: string
}
```

Do not map Google data directly into Payload blocks from scraper output. Always normalize first, then map normalized data into Payload fields.

## Admin Settings

Add a collapsible group to the existing Admin global for business profile sync overrides:

- enabled override: env, enabled, disabled
- fetch transport override: env, Firecrawl, direct
- Google Maps cookie header override
- Firecrawl wait time override
- max profiles per run
- max updates per profile
- max photos per profile
- dry-run/debug mode

The cookie override should be treated as a secret. Field-level read access should require an authenticated user. The server-side job can intentionally read it with `overrideAccess: true`, matching the brunchvalley pattern.

## Scheduled Job

Add:

```txt
src/jobs/index.ts
src/jobs/syncBusinessProfiles.ts
```

Register the tasks in `payload.config.ts`:

```ts
jobs: {
  access: { run: ... },
  tasks,
}
```

Recommended task:

```ts
slug: 'sync-business-profiles'
schedule: [
  {
    cron: process.env.BUSINESS_PROFILE_SYNC_CRON || '0 */6 * * * *',
    queue: 'business-profiles',
  },
]
```

The production cron should call Payload's jobs endpoints with `CRON_SECRET`, using the same operational shape as brunchvalley's `scripts/cron-payload-jobs.sh`.

## Page Merge Strategy

The sync job should preserve editor-authored page content.

For each enabled profile:

1. Fetch and normalize the public business profile.
2. Store the normalized snapshot on the profile collection.
3. Import or update media assets for synced photos if needed.
4. Build replacement synced blocks for each profile section.
5. Load the linked page.
6. Replace only blocks where `sync.source === 'business-profile'` and `sync.profile` matches the profile.
7. Preserve all other page blocks in place.
8. If a synced section does not exist on the page, append it in a deterministic order.
9. If Google no longer exposes a section, either hide the block or mark it stale based on an admin setting.
10. Update sync status and timestamps.

Default synced block order:

```txt
businessInfo
businessHours
businessPopularTimes
businessPhotos
businessReviews
businessServices
businessQA
businessMap
```

Scheduled job writes are administrative writes, so use `overrideAccess: true` deliberately and pass `req` to nested Payload operations.

## Limitations and Risks

Scraping Google Maps is inherently less stable than an official API:

- Google can change DOM structure or embedded data indexes without notice.
- Auth/cookie behavior can change.
- Some sections are not consistently exposed across desktop, mobile, region, language, or business category.
- Photos and reviews may be paginated, lazy-loaded, or partially unavailable.
- Firecrawl may return different output depending on wait time and region.

The implementation should save raw fixtures for parser tests and record clear sync errors when a section cannot be parsed.

## Implementation Sequence

1. Add `business-profiles` collection and admin sync settings.
2. Add synced block configs/components and register them with Pages and `RenderBlocks`.
3. Port/adapt Firecrawl fetch and override helpers from brunchvalley.
4. Add parser fixtures from real Google Maps profile HTML.
5. Build normalizer and block mapper.
6. Build the page merge function with tests proving manual blocks are preserved.
7. Add automatic draft page creation for new profiles that do not already have a linked page.
8. Add scheduled Payload task and optional manual sync endpoint/admin button.
9. Generate Payload types and import map.
10. Run TypeScript and integration tests.

Validation commands after implementation:

```bash
pnpm run generate:types
pnpm run generate:importmap
pnpm exec tsc --noEmit
pnpm run test:int
```
