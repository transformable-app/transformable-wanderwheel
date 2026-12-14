# Wanderwheel · Payload CMS build plan

**Proposed first release** — A signed-in traveler opens a private road trip, browses each day on a map and timeline, finds nearby places, logs stops and bike rides offline, and sees the same logbook on another device after sync. Payload owns persisted data, membership, validation and discovery. React Native owns the screens, maps, weather artwork, permissions, timer and offline queue.

**Build the Chicago day first.** Use the [Trip Journal workshop](../workshop/02-trip-journal.html) and [sample day response](./wanderwheel-day.example.json) as the shared acceptance case. See the [implemented API and setup notes](./wanderwheel-mobile.md) for the current contract and differences from this plan.

## Starting point

- Extend the current [Payload configuration](../src/payload.config.ts) in place. This checkout identifies as `transformable-profile` and pins Payload 3.96.0, Next.js 16.4.6 and the MongoDB adapter. Keep the App Router, Payload admin, Users, Roles, public Media, email, jobs, existing website and workspace patches.
- The sibling `3twenty9cms-starter` at `63cf59b` has mobile response helpers, Events and Destinations. Adapt its `src/lib/mobile.ts` conventions for versioning, explicit response fields, errors and bounded pagination. Those modules are absent here. Use a single geospatial catalog for the workshop's four kinds of discovery. No dependency on the sibling project at runtime.
- Before deployment, replace the copied Profile package identity, image, database defaults and branding in a separate change. Verify dedicated database and media volumes, secrets, SMTP and HTTPS `SERVER_URL` on a device-reachable host. Preserve existing environment values and avoid running the generic site seed against a live database.

## What the app needs

| Workshop flow | Payload responsibility | React Native responsibility |
| --- | --- | --- |
| Today | Trip summary, selected day, ordered timeline, two local picks and location for weather | Date strip, illustrated van and scenery, day/night conditions, miles traveled and remaining |
| Itinerary | Day list, planned van route, per-day stops, schedule changes and arrivals | Switch between full route and local map, focus a pin, add or reschedule a stop |
| Explore | Published trails, events, stops and camps near the selected place, event window, trail details | All / Trails / Events / Stops filters, layers, detail sheet, elevation chart and Add to itinerary |
| Logbook | Visited stops, saved rides, notes and whole-trip ride count and distance | Log an unscheduled stop, enter a ride manually or finish, review and save a timed ride |
| Share trip | Time-limited recipient access, latest location and revocation | Explicit opt-in, audience and duration picker, preview, countdown and stop control |

The workshop selects variant 1 and stores a plan and rides in browser storage. Its other layouts are alternative presentations. Replace the fixed day 2, Chicago-only nearby list, projected pixel paths and browser timers with data or native behavior. The ten-day example is a fixture, not a limit.

## Payload collections and admin

Register the following in `src/payload.config.ts`. Keep configs in `src/collections/`, trip access checks in `src/access/`, domain operations and response mappers in `src/lib/wanderwheel/`, and typed Payload endpoints in `src/endpoints/wanderwheel/`. Use generated Payload types on the server. Publish a separate mobile schema so changes to admin fields cannot change a released app's response.

| Slug | Stored fields and constraints |
| --- | --- |
| `trips` | Owner → users, unique member rows with user and editor/viewer role, title, origin label and point, status (planned/active/completed/archived), currentDayId, planned and traveled meters, optional validated route LineString, revision. Ordered days have stable IDs, local date, city, region, IANA time zone, center point and optional scene key. Index owner and member user. |
| `stops` | Trip, dayId, createdBy, clientId, kind (stop/camp/trail/event), name, optional point and discovery reference, scheduledAt, visitedAt, note, revision. Store a snapshot of selected catalog details when scheduling. Index trip + dayId + scheduledAt. Require a scheduled or visited time. Allow manual entries without coordinates. |
| `discoveries` | Title, kind, summary, point, time zone, image, source URL, attribution, optional external ID, featured rank and drafts. Trails add difficulty, distance, ascent, optional LineString and ordered distance/elevation samples. Events require start and end instants. Index location and publication/event dates. |
| `rides` | Trip, dayId, rider from session, clientId, name, optional scheduled trail stop and discovery, startedAt, durationS, distanceM, note and source (manual/timer). Index trip + startedAt and linked stop. Each confirmed ride is a distinct activity. |
| `trip-shares` | Later phase. Trip, sender, selected recipient IDs, issuedAt, expiresAt, revokedAt, optional latest point and observedAt. Keep a single current sample per session. Index recipient and expiry. Exclude from versions and generic exports. |

**Editorial workflow.** Group Discoveries under Wanderwheel. Give authorized staff a draft → preview → publish workflow with kind-specific fields and filters for kind, publication and event dates. Validate coordinate ranges, event order, ascending profile distances and positive measurements. Require source attribution where applicable. Only approved catalog artwork belongs in the starter's [public Media collection](../src/collections/Media.ts). Keep private trips out of generic admin lists, search, MCP and exports. Provide a separate, permission-checked operation to provision members for the pilot.

**Day and route rules.** Treat the origin as the departure point, then use one row per travel day, including rest days. Derive the destination from the last day, dates and count from the ordered rows, and the displayed number from the row's position. Changing the selected tab never advances the trip. The owner sets current day and road progress. Compute remaining meters as max(0, planned − traveled). Bike rides never add van miles. Reject removal or reassignment of days with existing entries until those entries are moved. Keep route geometry out of the summary response.

**Time and units.** Keep calendar dates as YYYY-MM-DD and instants in UTC. Resolve edits in the selected day's zone, validate the local date, reject nonexistent times and require an explicit offset when ambiguous. Use integer meters and seconds on the wire, miles, feet and minutes for workshop display. Use [Payload point fields](https://payloadcms.com/docs/fields/point) and GeoJSON in [longitude, latitude] order. The workshop's weather pairs use the opposite order. Obtain real geometry from an approved source or a validated import. Render only markers when paths or elevation samples are absent.

**One logbook.** Derive a regular stop's logged state from visitedAt and a scheduled trail's completion from a linked ride. A ride save writes one ride and the day query joins on the stop ID. It never needs a second stop update. Include logged non-trail stops and rides once each, without duplicating trail entries. Aggregate ride totals across all pages. Repeated visits to the same discovery are valid. Preserve saved names and notes if an editor later unpublishes a listing.

## Identity and authorization

1. Reuse [Users](../src/collections/Users/index.ts) and the existing Customer role for travelers. Trip owner/editor/viewer are scoped to a trip. Provision the first Admin privately, ensure Customer exists with a targeted idempotent setup step, and block public signup until both conditions hold. The first-user hook assigns Admin. Apply this guard to the existing [storefront registration route](../src/app/(payload)/api/storefront/create-account/route.ts) as well. Pilot accounts and memberships can be provisioned without open signup.
2. Before enabling traveler accounts, restrict modifications to roles, roleNames, API keys and other privileged fields across every write path. Customer self-updates must use an explicit safe field list. Test the starter's [role restrictions](../src/access/contentManagerRestrictions.ts), job runner, migration, preview, business sync and other signed-in-only operations for unintended traveler access. Require appropriate staff permissions for privileged actions. Preserve first-admin setup and staff use.
3. Under `/api/users`, use `POST /login`, `GET /me`, `POST /refresh-token` and `POST /logout`. Send the [Payload JWT header](https://payloadcms.com/docs/authentication/jwt) as `Authorization: JWT <token>` over HTTPS. Use [platform-protected credential storage](https://reactnative.dev/docs/security) and clear account-specific caches on sign-out. Never ship a CMS or MCP API key. Verify email recovery and session expiration on both platforms.
4. An owner controls trip details and membership. Owners and editors can schedule, reschedule and log entries. Viewers can read the shared itinerary, notes and logbook. Only the person sharing can publish their location. Membership alone grants no access to live location. Staff catalog access grants no implicit access to private journals.
5. Resolve membership from current records on every request. Apply trip constraints to lists and individual documents. Validate referenced day, stop, trail and trip together. Assign owner, author, rider and parent relationships on the server and prevent reassignment. Reject unknown fields. Enforce equivalent collection and field access on generic REST, GraphQL, relationships and bulk operations. Restrict private writes to trusted server operations via request context so raw writes cannot skip validation or concurrency checks.
6. Pass `req` through hooks and nested writes. Set `overrideAccess: false` on every [Local API operation acting for a user](https://payloadcms.com/docs/local-api/overview). Use depth 0, explicit selects and response allowlists. Return private data with `Cache-Control: private, no-store`. Exclude private labels, notes, coordinates, tokens and request URLs from [activity logging](../src/plugins/activityLog.ts), proxy logs and telemetry. Test with a second unrelated account.

## Proposed HTTP contract

Use Payload custom endpoints under **`/api/mobile/v1`**. The workshop's raw collection URLs describe the operations. The mobile paths below make trip scope explicit, limit response size and keep the app independent of Payload relationship depth. Only authentication uses the standard users routes. Require a signed-in traveler for all paths below except config.

| Method and relative path | Input and result |
| --- | --- |
| GET `/config` | API version, supported capabilities, map attribution and optional public branding. Expose no secrets. |
| GET `/trips` · POST `/trips` | List my accessible trips. Create a trip from title, origin and ordered days, assigning the caller as owner. |
| GET / PATCH `/trips/:id` | Summary, day strip, my role and minimal member labels. Owner edits trip details, route progress and current day. Keep membership changes separate. |
| GET `/trips/:id/route` | Ordered waypoints, optional van LineString, current day and totals. Show progress by waypoint if exact traveled geometry is unavailable. |
| GET `/trips/:id/days/:dayId` | [Example response](./wanderwheel-day.example.json). Return the selected day with timeline sorted by scheduledAt or fallback visitedAt, then ID. Include two ranked nearby cards. Return an empty list and nearbyStatus unavailable if discovery fails. |
| POST `/trips/:id/stops` · PATCH `/trips/:id/stops/:stopId` | Schedule from a discovery or a custom name, log a walk-in, change time/day, update notes or record arrival. Return the saved entry and revision. Refresh affected days and logbook. |
| GET `/nearby?lng=-87.63&lat=41.89&radiusKm=15&date=2026-06-16&timeZone=America%2FChicago&kind=all` | Published items within radius. Match events overlapping the local day, including overnight events. Stops includes camps. Sort by distance then ID. Validate ranges, cap radius at 50 km and redact query coordinates. |
| GET `/discoveries/:id` | Published detail with optional geometry, profile and source credit. Keep heavy geometry out of lists. |
| POST `/trips/:id/rides` | Validate and save a confirmed ride. If linked to a scheduled stop, require a matching trail on that trip and day. Return saved ride and linked stop ID. |
| GET `/trips/:id/logbook` | Reverse chronological entries with type, author label, local day, time, details and notes. Include rideCount and totalRideDistanceM. |
| POST / GET `/trips/:id/shares` · DELETE `/trips/:id/shares/:shareId` | Later phase. Start, list my sessions or revoke. Accept recipient IDs and durationMinutes of 60, 240 or 1440. |
| PUT / GET `/trips/:id/shares/:shareId/location` | Later phase. Sender replaces the latest point. Sender preview and selected recipients receive the same limited view with trip title, day, location, observedAt and expiresAt. |

List responses use `{ docs, page, limit, totalDocs, hasNextPage }` with default 20 and maximum 100. Use opaque string IDs. Return 201 for creates, 200 for reads and updates, 204 for revocation. Errors use `{ "error": { "code": "REVISION_CONFLICT", "message": "This stop changed on another device." } }`. Use 401 for expired authentication, 403 for insufficient role, 404 for inaccessible or missing records, 409 for a reused ID with different data, 412 for stale revisions, 422 for field errors and 429 for rate limits.

### React Native handoff

1. Fetch config, sign in and load the trip list. If empty, offer creation. Otherwise reopen the last accessible trip or present the picker. Fetch the trip's day strip and use currentDayId, falling back to the first day for a planned trip.
2. Mock `GET /api/mobile/v1/trips/trip-phl-tacoma/days/day-chicago` with the JSON example. Keep selectedDayId separate from currentDayId. Cache by account, trip and day so an older response never replaces a more recent selection.
3. To mark Millennium Park visited, send `PATCH /api/mobile/v1/trips/trip-phl-tacoma/stops/stop-millennium` with `If-Match: "1"` and `{"visitedAt":"2026-06-16T17:35:00Z","note":"Lunch by the gardens."}`. Expect revision 2 and status logged. For an unscheduled visit, POST a new stop with clientId, dayId, name and visitedAt instead.

### Example ride write

Save the scheduled Chicago Riverfront ride with `POST /api/mobile/v1/trips/trip-phl-tacoma/rides`. A reviewed timer submits the same shape as manual entry with a different source.

```json
{
  "clientId": "a22e6a28-0074-47ce-8375-64ce22917da4",
  "dayId": "day-chicago",
  "stopId": "stop-riverfront",
  "discoveryId": "trail-riverfront",
  "name": "Chicago Riverfront",
  "startedAt": "2026-06-16T15:30:00Z",
  "durationS": 1200,
  "distanceM": 4023,
  "source": "timer",
  "note": "Along the river before lunch."
}
```

After saving, reload June 16 to see the scheduled trail marked as logged. Seed the Cleveland Lakefront ride at 14,806 meters and 3,180 seconds. Adding the Chicago ride yields two rides and 11.7 miles. The header remains at 760 road miles.

## Offline use and privacy

- **Sync.** Cache the last authorized trip, selected days, logbook and catalog details in encrypted, account-scoped native storage. Show last sync and pending writes. Persist a UUID clientId before each trip, stop or ride creation. Enforce a unique index per collection on creator + clientId and store a normalized request hash. Replay an identical authorized create with the same record ID. Reject a different payload. Sync parent records before dependents and replace local references with returned IDs.
- **Edits.** Require an `If-Match` revision on PATCH. Atomically match document ID, permitted scope and revision while incrementing it. Prove this with simultaneous writers on the actual adapter. A read followed by an unconditional update is insufficient. On 412, refetch, acknowledge an already-applied change or show both versions for review. Never silently overwrite another traveler's notes. Revalidate membership before replay, purge inaccessible data on removal and clearly disclose that offline copies cannot be recalled instantly.
- **Database.** The supplied [Compose setup](../docker-compose.yml) runs standalone MongoDB. Keep core mutations single-document and ensure unique indexes exist before accepting writes. The special Pages storage hook is page-specific. If future features require atomic multi-document changes, use a [replica set and shared request transaction](https://payloadcms.com/docs/database/transactions) and test rollback.
- **Weather.** Default to current conditions at the selected day's center, even for a future day. Match the workshop's optional rounded device coordinates, 15-minute cache, stale label, manual refresh and selected-city fallback. Keep weather permission independent of sharing. Confirm provider terms and attribution before release. Never persist weather location as a trip update.
- **Rides.** Keep a recoverable start time locally. Discard makes no request. Finish opens a review form for time, distance and notes. Defer GPS track recording. Any later track requires separate private storage and consent, independent of route and sharing data.
- **Sharing.** Ship behind a disabled capability until tested. For the pilot, select existing trip members by ID. Require explicit consent, sender-only online updates, server-clock expiry and recipient checks at every read. Return only active, addressed sessions to recipients. Reject out-of-order samples and hide stale locations. Stop local tracking immediately on revoke, clear the stored point on revocation and purge expired points. If offline, show revocation pending until acknowledged. Never queue location samples, cache shared views or promise remote revocation while disconnected. No public links or background tracking in the pilot.

## Delivery order and acceptance

1. **Foundation and contract.** Record baseline tests, isolate deployment settings, protect account creation and privileged operations, define request/response schemas and generate a small TypeScript client for React Native. Add the example to contract tests. Verify Admin, traveler and anonymous boundaries over HTTP before distributing credentials.
2. **First working day.** Add trips, stops and discoveries, staff catalog editing, access filters and a repeatable development-only fixture. Seed Philadelphia as the origin and Cleveland through Tacoma as June 15–24, with Chicago selected. Verify an owner sees The Loop logged at 9:30, Chicago Riverfront at 10:30, Millennium Park at 12:30 and Jazz at Navy Pier at 19:00 local. A stranger cannot read the trip by ID or nested population. Add a stop, restart the app and confirm persistence.
3. **Itinerary and Explore.** Implement route and local views, publish/unpublish, filters, radius, event windows and rescheduling. Test another city, a day with no catalog results, a timezone boundary, missing geometry and weather denial. Confirm unpublished records never appear in discovery.
4. **Logbook and offline pilot.** Add rides, logbook totals, replay and conflict handling. Test manual and timed saves, airplane mode, app restart, dropped responses, two simultaneous edits, revoked membership and logout on iOS and Android. A replay must never count a ride twice.
5. **Sharing release.** Test sender, selected member, unselected member and outsider on separate sessions. Verify preview parity, denied permission, expiry, immediate online revocation, offline stop, stale points and removal from the trip. Enable the capability only when those checks pass.

For each implementation slice, run `pnpm generate:types` after schema changes, `pnpm generate:importmap` after component changes, `pnpm exec tsc --noEmit`, `pnpm lint` and `pnpm test:int`. Add API integration tests against isolated MongoDB and admin scenarios to `pnpm test:e2e`. Run `pnpm build` and test the generated client on devices before release. Keep the workshop unchanged as the comparison reference.

**Pilot assumptions to revisit** — Staff curate the catalog and provision initial travelers. Owners manage road progress manually. Sharing initially targets signed-in trip members. Automated routing, external listing feeds, self-service invitations, public links and continuous GPS collection require separate product decisions.
