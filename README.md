# Wanderwheel

Wanderwheel is a trip planner and travel journal with a Next.js web journal, a Payload CMS backend, and an Expo / React Native mobile app. MongoDB stores trips, itinerary stops, rides, discoveries, and journal media.

## Features

- **Trip journals** — Organize multi-day itineraries, record stops and rides, attach photos and videos, and browse the trip logbook.
- **Web journal** — View the journal at `/` and trip journals at `/trips/[slug]`, with maps, timelines, and weather visuals.
- **Mobile app** — Connect the iOS or Android app to your Wanderwheel server, sign in, manage trips, and use account-scoped offline storage and queued edits.
- **Trip collaboration** — Manage trip members with owner, editor, and viewer permissions. Optional location sharing is disabled by default.
- **Discoveries and planning** — Browse catalog content and use route, place, weather, fuel, charging, and AI planning services when configured.
- **Admin tools** — Manage users, discoveries, media, and trips through Payload at `/admin`.

## Screenshots

![Wanderwheel trip dashboard with itinerary, route map, and trip journal](docs/wanderwheel-dashboard.png)

## Local setup

Use the Node.js and pnpm versions supported by [package.json](package.json). The repository pins pnpm through its `packageManager` field.

```bash
cp .env.example .env
pnpm install --frozen-lockfile
```

Set these values in `.env`:

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | MongoDB connection, for example `mongodb://127.0.0.1:27017/wanderwheel_local`. |
| `PAYLOAD_SECRET` | A strong secret for Payload authentication. |
| `SERVER_URL` | Public server origin, such as `http://localhost:3000`; use a device-reachable address for physical mobile devices. |
| `CRON_SECRET` | Secret for authenticated job requests. |
| `PREVIEW_SECRET` | Secret for draft preview requests. |

```bash
pnpm dev
```

Open `http://localhost:3000/admin` and create the first Admin account privately. Create a separate Customer account for mobile testing. Open `http://localhost:3000` for the web journal.

## Mobile app

The mobile app lives in `apps/mobile` and has its own dependencies and lockfile:

```bash
cd apps/mobile
pnpm install --frozen-lockfile
pnpm start
```

Use `pnpm ios` or `pnpm android` from that directory to build and run the native app. Enter your Wanderwheel server URL in the app's server setup screen. A physical device needs an address it can reach; `localhost` points to the device itself.

See [the mobile handoff](docs/wanderwheel-mobile.md) for API usage, demo seeding, media uploads, revision handling, and deletion behavior. See [AGENTS.md](AGENTS.md#mobile-ios-simulator-build-command-line) for the Xcode CLI simulator build procedure.

## Data and API

The mobile API is served under `/api/mobile/v1`. Authentication uses Payload's `/api/users/login` endpoint.

- `trips` — Trip details, days, membership, and revision state.
- `stops` and `rides` — Itinerary and journal entries, including media references.
- `trip-shares` — Expiring location-sharing sessions.
- `discoveries` — Public catalog listings managed through the admin.
- `wanderwheel-cache` — Server-only cache for external service results.

Journal writes go through the mobile API with revision checks and idempotency handling. Keep generic Payload updates disabled for stops, rides, and shares. Admins can manage trips in every environment; admin edits advance the trip revision so stale mobile writes receive `412 REVISION_CONFLICT`.

Location sharing requires `WANDERWHEEL_SHARING=true`. Keep it disabled until consent and device checks are complete. Share coordinates remain private to the authorized mobile API.

## Optional services

| Configuration | Enables |
| --- | --- |
| `GOOGLE_MAPS_API_KEY` | Google Directions and Places integrations. |
| `GEMINI_API_KEY`, optional `GEMINI_MODEL` | AI planning, briefing copy, and discovery enrichment. |
| `NREL_API_KEY` | EV charging station projections. Without a key, station lists are empty. |
| `WANDERWHEEL_EVENTS_AUTO_PUBLISH=false` | Keeps sourced events in draft for review. |
| `SMTP_*` | Account and password-reset email. |
| `WANDERWHEEL_STRIPE_PAYMENT_LINK`, `WANDERWHEEL_STRIPE_PAYMENT_LINK_ID`, `STRIPE_WEBHOOKS_SIGNING_SECRET` | Paid account checkout through Stripe Payment Links. Requires SMTP, `SERVER_URL`, and an existing admin. |
| `REVENUECAT_PURCHASE_LINK`, optional per-plan purchase links | RevenueCat hosted web checkout (`GET /api/wanderwheel/checkout`). |
| `REVENUECAT_WEBHOOK_SECRET`, `REVENUECAT_SECRET_API_KEY`, `REVENUECAT_ENVIRONMENT` | RevenueCat webhook verification and live subscriber reconciliation. |
| Optional `REVENUECAT_IOS_*` / `REVENUECAT_ANDROID_*` product IDs | Native store product IDs when they differ from the web product IDs. |

Weather uses Open-Meteo. Daily briefings fall back to deterministic copy when Gemini is unavailable. Trip enrichment jobs pre-warm routes and nearby discovery data.

For paid account checkout, send Stripe's `checkout.session.completed` and `checkout.session.async_payment_succeeded` events to `/api/wanderwheel/account/webhook`.

- `GET /api/wanderwheel/checkout` — Authenticated RevenueCat hosted web checkout redirect (`?plan=monthly|annual|lifetime`).
- `POST /api/wanderwheel/revenuecat/webhook` — Verifies RevenueCat subscriber state and mirrors entitlements onto `users.entitlements` (`free` | `pro` | `lifetime`).
- See [docs/revenuecat-payload-mobile.md](docs/revenuecat-payload-mobile.md) for RevenueCat web and mobile setup, environment variables, and verification steps.

Payload's job runner uses `PAYLOAD_JOBS_AUTORUN` and `PAYLOAD_JOBS_AUTORUN_CRON`. Enable autorun on only one production replica.

Customer video uploads are saved with `processingStatus: pending` on the Media record. The `processJournalVideos` job converts them to H.264 MP4 and adds a thumbnail. It starts right after an upload and also checks every minute. A watchdog releases videos stuck in processing for more than 10 minutes, and transient failures are tried up to three times. This worker runs even when `PAYLOAD_JOBS_AUTORUN` is unset; set it to `false` to turn the worker off on an instance.

## Docker deployment

[docker-compose.yml](docker-compose.yml) runs the published Wanderwheel image and MongoDB, with persistent volumes for the database and uploaded media.

Set `PAYLOAD_SECRET`, `SERVER_URL`, `CRON_SECRET`, and `PREVIEW_SECRET` in `.env`. Replace the default MongoDB credentials using `MONGO_INITDB_ROOT_USERNAME` and `MONGO_INITDB_ROOT_PASSWORD`; optionally set `MONGO_DATABASE`.

```bash
docker compose up -d
```

The default image is `ghcr.io/transformable-app/transformable-wanderwheel:latest`. Override it with `WANDERWHEEL_IMAGE`. Compose constructs `DATABASE_URL` for its MongoDB service and copies `SERVER_URL` into `NEXT_PUBLIC_SERVER_URL` in the app container.

For a deployment without Docker, provide a reachable MongoDB database and run `pnpm build` followed by `pnpm start`. Back up both MongoDB and uploaded media.

## Development

| Command | Purpose |
| --- | --- |
| `pnpm dev` | Start the web app and Payload admin. |
| `pnpm build` / `pnpm start` | Build / run the production server. |
| `pnpm exec tsc --noEmit` | Check TypeScript. |
| `pnpm lint` | Run ESLint. |
| `pnpm generate:types` | Regenerate Payload types after schema changes. |
| `pnpm generate:importmap` | Regenerate the admin component import map. |
| `pnpm test:int` | Run Vitest tests. |
| `pnpm test:e2e` | Run Playwright tests. |
| `pnpm test` | Run both test suites. |

The journal REST integration tests require a dedicated local MongoDB database such as `ww_test_local` and `WANDERWHEEL_SHARING=true`; see the mobile handoff for setup. Do not use a production database for tests or demo seeding.

Project layout:

- `src/app/(journal)` — Web journal routes.
- `src/app/(payload)` — Payload admin and API routes.
- `src/collections/Wanderwheel.ts` — Journal and discovery collection definitions.
- `src/endpoints/wanderwheel.ts` — Mobile API endpoints.
- `src/lib/wanderwheel` — Shared schemas, API client, and service helpers.
- `src/jobs` — Background ingestion and enrichment tasks.
- `apps/mobile` — Expo mobile app.

See [AGENTS.md](AGENTS.md) for project development conventions and [the planning chat notes](docs/wanderwheel-plan-chat.md) for the AI planning workflow.
