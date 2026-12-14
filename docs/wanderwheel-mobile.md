# Wanderwheel mobile handoff

Run the Payload project with its pinned pnpm and a Node version supported by the manifest. Set a dedicated MongoDB DATABASE_URL, PAYLOAD_SECRET and the device-reachable SERVER_URL. Run `pnpm install --frozen-lockfile` and `pnpm dev`. Bootstrap the first Admin privately in /admin. Startup ensures the Customer role and required indexes exist. Only enable public registration after verifying the admin account. Create a **separate Customer** for mobile testing. Keep privileged and traveler accounts separate.

Use the Wanderwheel → Discoveries admin collection for public catalog content. Staff can save drafts, publish listings and attach public media. In development, Admin users have read-only access to Trips, Stops, Rides and Trip Shares under Wanderwheel. Share coordinates remain restricted to the mobile API. Production hides these four collections from the admin panel. The owner can replace the editor/viewer roster through PUT /api/mobile/v1/trips/:trip/members with an array of user IDs and roles and the trip's quoted If-Match revision. Any signed-in user may use trips; only existing users qualify as members. There is no public user directory.

## React Native

Use [client.ts](../src/lib/wanderwheel/client.ts) and [schema.ts](../src/lib/wanderwheel/schema.ts) together with Zod 4.6.6. Obtain a JWT through POST /api/users/login with email and password. Pass a function that reads the current token from secure device storage. Implement refresh, sign-out, permissions and account-scoped offline storage in the native app.

```ts
const api = wanderwheel(serverOrigin, readToken)
const { docs } = await api.trips()
if (docs.length) {
  const trip = api.trip(docs[0].id)
  const today = await trip.day(docs[0].currentDayId)
  const log = await trip.logbook()
}
```

See the [operation list](./wanderwheel-payload-build-plan.md#proposed-http-contract). Use returned record IDs for every relationship. IDs in the static JSON are illustrative. Day IDs are client-defined stable keys. Set all required creation fields in the schema. Day definitions are fixed after creation in this version. A scheduled trail can change time within its day. Rescheduling across days is supported for ordinary stops. Dates are UTC instants with Z, checked against the day zone. On each create, persist a fresh UUID clientId and reuse it only for identical retries. A 409 indicates changed data for that ID. On 412, refetch before reconciling the edit. No automatic background location uploads.

Sharing stays off unless WANDERWHEEL_SHARING=true. Check config before exposing controls. A sender selects current trip members for 60, 240 or 1440 minutes. Only the latest sample is stored. Send UTC observedAt after starting the session. A sample older than two minutes is hidden. Revocation clears the point. Expiry is enforced on read and MongoDB removes expired sessions asynchronously. Do not log location queries or cache sharing responses. Require HTTPS, edge rate limits and query redaction before public deployment.

## Reproduce Chicago locally

Use a dedicated database matching `mongodb://127.0.0.1:27017/ww_demo_local` with its own Admin and Customer. Export DATABASE_URL, DEMO_EMAIL and DEMO_PASSWORD in the local shell and run `pnpm payload run scripts/seed-wanderwheel.ts`. The script uses the Customer login and refuses production or non-demo databases. It adds the ten-day itinerary, Chicago catalog picks and timeline, and the Cleveland ride. Repeating the same seed preserves existing records. The fixture provides waypoints only. Supply licensed route geometry for real maps.

For the REST integration suite set DATABASE_URL to a fresh local database such as `mongodb://127.0.0.1:27017/ww_test_local`, set WANDERWHEEL_SHARING=true and run `pnpm test:int`. The journal test skips other database names. The production app does not need demo credentials.
