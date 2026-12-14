# Wanderwheel

Payload CMS and the React Native trip journal API. See the [mobile handoff](docs/wanderwheel-mobile.md) for setup, demo data and verification. The original starter website features remain available.

## Starter website

Payload-powered website and business profile CMS for building editable public pages while syncing selected business profile sections from Google Maps-derived data.

Built with [Payload CMS](https://payloadcms.com), [Next.js](https://nextjs.org), MongoDB, and Docker.

This project works with [transformable-nodesui](https://github.com/transformable-app/transformable-nodesui).

## From Agent Plan to published content

NodesUI's **Agent Plan** turns a content brief into published content on any connected compatible Payload site, including **Profile**. It invokes an **n8n agent** with the brief and target schema, validates the proposed content, and saves a draft on the target site. Review and refine the draft in Agent Plan, then approve publication. Profile is one example destination; other compatible Payload sites can connect through the companion plugin and scoped API credentials.

![Agent Plan invokes an n8n agent, validates and saves a draft on a connected Payload site such as Profile, then publishes after review and approval.](docs/diagrams/agent-plan-publishing.gif)

[View the static diagram](docs/diagrams/agent-plan-publishing.svg)

## Features

- **Editable website pages** - Build public pages with Payload layout blocks, drafts, preview, SEO, redirects, and on-demand revalidation.
- **Posts and updates** - Publish posts with rich content, media, related posts, search indexing, and draft workflows.
- **Business profiles** - Store Google Maps URLs, resolved Place IDs, sync status, raw snapshots, popularity data, and linked Payload pages.
- **Synced profile blocks** - Render business information, hours, popular times, photos, reviews, services, maps, questions, and owner updates as page blocks.
- **Business profile jobs** - Fetch profile data through Firecrawl or direct fetch, resolve Places API IDs, import photos into Payload media, and refresh linked pages.
- **Admin customization** - Manage admin branding, login copy, dashboard content, header/footer navigation, index pages, and migration tools.
- **Production tooling** - Docker image, Compose stack, Payload jobs autorun, Sentry hooks, SMTP email support, reCAPTCHA form validation, Dittofeed tracking, and sitemap/LLM text routes.

## Quick Start

1. Clone the repo and create a `.env` in the project root. Set at least:
   - `PAYLOAD_SECRET` - secret for Payload auth and JWT encryption.
   - `NEXT_PUBLIC_SERVER_URL` - public URL of the app, such as `http://localhost:3000`.
   - `CRON_SECRET` - secret for cron/job endpoints.
   - `PREVIEW_SECRET` - secret for draft preview requests.
   Optional: `SMTP_*` for email, `NEXT_PUBLIC_RECAPTCHA_SITE_KEY` and `RECAPTCHA_SECRET_KEY` for forms, `NEXT_PUBLIC_SENTRY_DSN` for Sentry, `DITTOFEED_ENABLED`, `DITTOFEED_WRITE_KEY`, `DITTOFEED_AUTH_HEADER`, and `DITTOFEED_API_BASE_URL` for Dittofeed tracking, `GOOGLE_MAPS_API_KEY`, `FIRECRAWL_API_KEY`, `FIRECRAWL_BASE_URL`, and `BUSINESS_PROFILE_*` settings for profile sync. MongoDB credentials default in Compose; override with `MONGO_INITDB_ROOT_USERNAME`, `MONGO_INITDB_ROOT_PASSWORD`, and `MONGO_DATABASE` if needed.
2. Start the stack with Docker Compose using this project's [docker-compose.yml](docker-compose.yml):
   ```bash
   docker-compose up
   ```
3. Open `http://localhost:3000/admin`, create an admin user, then configure **Pages**, **Posts**, **Business Profiles**, and site globals.

## Collections

### Pages

Editable public pages. Pages support drafts, preview, SEO, redirects, hero settings, and a large block library for manually authored sections.

- **Title / slug** - The public URL and admin title.
- **Hero** - Configurable page hero content.
- **Layout blocks** - Content, media, forms, galleries, accordions, tabs, stats, testimonials, business profile blocks, and other reusable sections.
- **SEO** - Payload SEO plugin fields.
- **Drafts** - Editors can preview pages before publishing.

### Posts

Blog posts, news, and synced business profile updates.

- **Title / slug** - The public post URL and listing title.
- **Authors** - Related users with population hooks.
- **Published at** - Publication timestamp.
- **Content and blocks** - Rich text plus page-style layout blocks.
- **Related posts** - Manual editorial relationships.
- **SEO and search** - SEO plugin metadata and search plugin indexing.
- **Drafts** - Posts can be drafted, previewed, scheduled, and published.

### Business Profiles

Source records for profile-page syncing.

- **Name** - Label shown in the admin.
- **Enabled** - Whether the profile is included in sync runs.
- **Page** - Linked Payload page. If omitted on create, a page is created automatically.
- **Google Profile** - Google Maps URL, resolved Place ID, and geocoded coordinates.
- **Sync status** - Status, transport, last synced time, and error output.
- **Sync limits** - Optional per-profile limits for photos, reviews, and updates.
- **Snapshots** - Latest normalized profile data, owner updates, popular times, wait times, and time-spent data.

The sync job refreshes only business-profile-owned sections on the linked page, leaving manually authored page content intact.

### Media

Upload collection for images, video, and other assets used by pages, posts, admin branding, and synced business profile photos. Business profile photo imports are stored here when available so public pages render local Payload media instead of only remote URLs.

### Roles

Admin role records used by the custom access-control helpers. Ensure required roles exist before changing role-based collection, global, or admin visibility rules.

### Users

Auth-enabled admin users. User roles are used by access control to separate full admins from restricted manager roles.

## Globals

### Admin (`admin-settings`)

Controls Payload admin branding and operations.

- **Business profile sync** - Runtime overrides for sync enablement, transport, Google cookie, Firecrawl wait/timeout, raw HTML logging, run limits, photo/review/update limits, and auto-publishing synced updates.
- **Admin panel icon** - Navigation icon and admin favicon source.
- **Login screen** - Login logo and welcome content.
- **Dashboard welcome banner** - Extra dashboard content.

### Header (`header`)

Navigation data rendered by the public site header.

### Footer (`footer`)

Footer navigation and public footer content.

### Index Pages (`index-pages`)

Configuration for generated listing pages, including posts index content, hero slider settings, blocks, and SEO metadata.

### Migration Tools (`migration-tools`)

System global used by admin migration utilities.

## Access Control

- **Public content** - Published pages and posts are readable publicly.
- **Draft and admin content** - Authenticated users can manage content according to role restrictions.
- **Business Profiles** - Restricted to authenticated non-content-manager users.
- **Roles and system controls** - Managed by authenticated admins and hidden from restricted manager roles where configured.
- **Jobs** - Can run for logged-in users or requests with `Authorization: Bearer <CRON_SECRET>`.

Local API calls that pass a user should set `overrideAccess: false`, and nested Payload operations inside hooks should pass `req` so access and transaction behavior remain correct.

### Conditional page edits and publishes

1. Send an authenticated `GET /api/pages/:id?draft=true&depth=0` with the default field selection.
2. Copy the response `ETag` if it starts with `"profile-draft-`. Include both quotes.
3. Send it as `If-Match` on `PATCH /api/pages/:id`. For a draft save, add `?draft=true&depth=0`.
4. For a publish, send `PATCH /api/pages/:id` with `"_status": "published"` in the body.
5. On success, store the new `ETag` from the PATCH response.
6. If the response is `409` or `412`, fetch the draft again and review the changes before retrying.

If the response has no Profile revision tag, stop the conditional edit or publish. The API accepts one exact revision tag. Wildcards and tag lists receive `412`. Normal Payload access, validation, and document lock rules still apply.

Conditional writes work on standalone MongoDB, including the bundled Docker Compose database. Page saves, autosaves, publishes, and restores advance the revision, including updates without `If-Match`. On a replica set, the Payload adapter uses transactions when `DATABASE_URL` includes `replicaSet=<name>`.

#### Standalone MongoDB upgrade

Stop old Profile instances before you start the new version. Back up the database before the upgrade. Use the same Profile version on every app instance that writes to this database.

On startup, Profile creates the `profile_page_versions` MongoDB view. The database account needs permission to create and read this view. Existing pages keep their IDs and version history. The first write to each page records which version IDs are current. Each subsequent write saves the revision and version IDs together on the parent page.

Each standalone autosave writes a new version ID. If the preceding version was also an autosave, Profile retires that version. An interrupted write can leave an unreferenced version in MongoDB. After its first write, a page shows only referenced versions in the history and restore API.

Older Profile releases cannot read drafts saved with this storage. For a rollback to an older release, use the database backup from before the upgrade. After a database restore or a change to the MongoDB deployment, fetch a fresh revision tag.

## Jobs and Schedule

- **sync-business-profiles** - Fetches enabled business profiles, resolves Google Place IDs, retrieves profile data through Firecrawl or direct fetch, imports synced photos to Media, updates linked page business blocks, and syncs owner updates to Posts.

Payload job schedules are driven by `jobs.autoRun`. The Docker image enables Payload jobs autorun with:

- `PAYLOAD_JOBS_AUTORUN=true`
- `PAYLOAD_JOBS_AUTORUN_CRON=* * * * *`

The business profile task uses `BUSINESS_PROFILE_SYNC_CRON` or defaults to `0 */15 * * * *`. Business profile sync is disabled unless `BUSINESS_PROFILE_SYNC_ENABLED` is set to a true-ish value (`true`, `1`, `yes`, or `on`). Compose also defaults `BUSINESS_PROFILE_SYNC_CRON` to `0 */15 * * * *`.

For multiple app replicas, enable jobs autorun on only one instance to avoid duplicate sync work.

## Development

- `pnpm dev` - Start the Next.js dev server with Payload admin at `/admin`.
- `pnpm build` - Build the production app.
- `pnpm start` - Run the production server.
- `pnpm generate:types` - Regenerate Payload types after schema changes.
- `pnpm generate:importmap` - Regenerate the admin import map after adding or changing admin components.
- `pnpm test:int` - Run Vitest integration/unit tests.
- `pnpm test:int tests/int/pageRevision.int.spec.ts` - Run page revision tests with `PROFILE_PAGE_REVISION_TEST_MONGODB_URL` set to a test server.
- `pnpm test:e2e` - Run Playwright tests.
- `pnpm test` - Run integration and e2e tests.

Use `.env.example` as the local starting point. For local development without Docker, provide a reachable `DATABASE_URL`; for Docker Compose, the app service builds its own MongoDB connection to the `mongo` service.

After schema, collection, global, or admin component changes, regenerate types/import maps as needed before typechecking.

## Docker

### Run with Docker Compose

The repo includes a production Compose setup that runs the app and MongoDB:

1. Set required env in `.env`: `PAYLOAD_SECRET`, `NEXT_PUBLIC_SERVER_URL`, `CRON_SECRET`, and `PREVIEW_SECRET`. Optionally set SMTP, reCAPTCHA, Sentry, Firecrawl, Google Maps, and `BUSINESS_PROFILE_*` variables.
2. Run:
   ```bash
   docker-compose up
   ```
3. Open `http://localhost:3000/admin` and create your first user.

The app image is built from the project Dockerfile; Compose uses `ghcr.io/transformable-app/transformable-profile:latest` by default. Override with `TRANSFORMABLE_PROFILE_IMAGE`.

### Docker Deployment (GHCR)

Images are published to GitHub Container Registry:

- `ghcr.io/transformable-app/transformable-profile`

#### Run the Published Image

```bash
docker run --rm -p 3000:3000 \
  -e DATABASE_URL='mongodb://<host>/transformable_profile' \
  -e PAYLOAD_SECRET='<secret>' \
  -e NEXT_PUBLIC_SERVER_URL='https://your-domain.example' \
  -e CRON_SECRET='<cron-secret>' \
  -e PREVIEW_SECRET='<preview-secret>' \
  ghcr.io/transformable-app/transformable-profile:latest
```

#### Business Profile Sync in Docker

Set these only when profile syncing should run:

- `BUSINESS_PROFILE_SYNC_ENABLED=true`
- `BUSINESS_PROFILE_SYNC_CRON='0 */15 * * * *'`
- `GOOGLE_MAPS_API_KEY` for Google Directions API route generation and Place ID resolution.
- `FIRECRAWL_API_KEY` and optionally `FIRECRAWL_BASE_URL` for Firecrawl profile scraping.
- `BUSINESS_PROFILE_FETCH_TRANSPORT=firecrawl` or `direct`.
- `BUSINESS_PROFILE_GOOGLE_COOKIE` when Google Maps scraping needs a cookie header.
- `BUSINESS_PROFILE_SCRAPE_REQUEST_DELAY_MS` to space Firecrawl scrape requests. Defaults to `30000`.
- `BUSINESS_PROFILE_MEDIA_IMPORT_TIMEOUT_MS` to tune photo import timeouts.

## Production

1. Set `DATABASE_URL`, `PAYLOAD_SECRET`, `NEXT_PUBLIC_SERVER_URL`, `CRON_SECRET`, `PREVIEW_SECRET`, and any SMTP, reCAPTCHA, Sentry, Firecrawl, Google Maps, or business profile sync env required by the deployment.
2. Build and start with `pnpm build && pnpm start`, or use the Docker image.
3. For cron, rely on in-process `PAYLOAD_JOBS_AUTORUN` or call the Payload jobs endpoint on a schedule with `Authorization: Bearer <CRON_SECRET>`.
4. For business profile sync, keep profile sync disabled until required credentials and scraper settings are configured.

## Platform Questions

For Payload CMS: [Discord](https://discord.com/invite/payload) or [GitHub discussions](https://github.com/payloadcms/payload/discussions).
