# Luna implementation brief — one free Wanderwheel route

Let every new and existing free account plan and save one trip before asking for payment. Make the saved trip visible behind the subscription dialog. No card is needed to start.

## Recommended product rules

- One lifetime allowance per account. One route means one itinerary from the origin through the ordered day destinations. It can span multiple days and include stops. Following invitations, previewing, failed saves and retries do not consume it.
- Allow one initial automatic plan or manual setup. Explain before saving that changing the route later requires a subscription. Show a review step with origin, destinations and dates so mistakes can be fixed for free.
- After saving, keep the itinerary, map and journal usable for free. Allow title, notes, logbook, stops and rides within the saved route. Require a subscription for another trip, alternate routes, changed origin or day destinations, day additions/removals/reordering, AI replanning and route-changing rollbacks. A geometry refresh for the same itinerary is free. Deletion requires a warning and preserves the used allowance.
- Preserve current paid customers, admin capabilities and invited viewer restrictions. A lapsed subscriber retains read access to their history and journal access on the original free trip. Do not grant another free trip on cancellation. Keep subscription pricing and frequency configurable.

## Journal flow

1. In `src/components/Journal/index.tsx`, replace follower-only signup language with “Plan one trip for free and follow trips shared with you.” Keep the existing free registration payload and invite return path. Show **Plan my free trip** on an empty account and in the trip switcher even when shared trips exist. Never create a sample trip on login for a free account.
2. Use the existing trip form. Keep drafts local until intentional save. Label the action **Save my free route**. Disable repeat submits and retain the same clientId when retrying. If saving fails, keep the form and show a retry.
3. After the server confirms creation, navigate to the canonical trip URL. Carry a one-time flag scoped to the account and trip across the redirect. Consume it when the saved itinerary renders. Open the dialog once, never on normal reload, invite redemption or replay. Open it again on an explicit paid action, including a server-side denial. Preserve unsaved edits.
4. Reuse the journal dialog and style in `src/app/(journal)/journal.css`. Support keyboard focus, Escape, close, focus return and narrow screens. Keep the price and billing interval visible beside the action. If checkout is unavailable, offer retry and keep the trip accessible.

### Suggested dialog

**Your first route is saved**

You can keep this trip and its journal for free. Subscribe to plan more trips, change your route, and get AI help along the way.

Transformable.app covers the cost of AI planning and ongoing maintenance. Your subscription helps pay for both.

**Subscribe for {price} per {interval}** · **Continue with my free trip**

For later blocked actions use **Subscribe to plan another route** or **Subscribe to change this route**. After deletion use **Maybe later**. Never imply a charge has occurred.

## Backend implementation order

1. **Entitlements.** In `src/endpoints/wanderwheel.ts` replace the blanket follower rejection and forced viewer summary with an action policy combining membership, ownership and server-side billing state. Free registration assigns both Customer and Wanderwheel Follower. Customer alone cannot prove payment for new accounts. Explicitly preserve legacy paid access after auditing existing accounts. Keep follower invitations viewer-only. Check the trip visibility query, collection access and owner resolution. Keep generic writes closed and preserve revision checks.
2. **Persist the allowance.** Add a server-only Payload collection with unique user ID, reservation key, digest, lease expiry, consumed timestamp and original trip ID independent of trip deletion. Store billing identifiers and subscription state behind server-only access. Register it in `src/payload.config.ts`. Backfill existing free owners deterministically using their earliest owned trip. Shared trips never count.
3. **Create atomically.** Validate input and resolve existing requestKey/digest via the existing once helper before gating. Reserve the allowance atomically before planRouteDetails, directions or enrichment. Concurrent different requests cannot both win. Return a retryable in-progress response while reserved. Commit trip creation and consumption together in a Mongo transaction where available. Otherwise persist a unique free-owner key on the trip, reconcile stale leases against committed trips before reuse, and prevent deletion until consumption is durable. Release only matching failed reservations. A post-save publishing failure must recover the saved trip without charging again or duplicating plan versions or jobs.
4. **Protect costs.** Compare normalized origin and ordered day centers on the server and reject replacement route geometry supplied by free clients. Cover edit, day deletion, chat, rollback and any alternate write paths. Permit bounded geocoding and necessary previews during setup. Rate-limit by account and IP before provider calls. Keep alternate suggestions and repeated AI generation paid. Review standalone directions, nearby, discovery and background enrichment so free clients cannot submit arbitrary new routes after saving. Use cached geometry for ordinary reads.
5. **Client contract.** Extend GET /api/wanderwheel/trips and `src/lib/wanderwheel/client.ts` with account capabilities such as canCreateTrip, freeTripAvailable and subscriptionStatus. Add per-trip canEditJournal and canChangeRoute. Keep followerId for compatibility. Include freeTripCreated only on a fresh free creation. Use HTTP 402 with code SUBSCRIPTION_REQUIRED and a reason such as NEW_TRIP or ROUTE_CHANGE in the existing error envelope. Keep 403 VIEWER_ONLY for unauthorized access, 409 for changed retry data and 412 for stale revisions. Check membership before revealing trip details. Update the mobile contract in `docs/wanderwheel-mobile.md`.
6. **Upgrade in place.** Inspect `src/app/(payload)/api/wanderwheel/account/` and `src/lib/wanderwheel/accountCheckout.ts`. Existing paid checkout emails a password setup link. Keep that flow separate. Add authenticated subscription checkout bound to the current user via a server-created Stripe customer/session and approved recurring price. Never match by email alone. Verify webhook signatures, product, customer and current subscription state. Deduplicate events and reconcile out-of-order renewals, payment failures, cancellations and expiry. Honor paid-through access for scheduled cancellations. Provide billing management. On return refetch permissions with bounded retries, show pending confirmation if needed, and preserve the same user, URL and trip. Canceling checkout leaves the free route intact. Never unlock from redirect parameters.

## Acceptance and rollout

- Test a new account and an existing follower with shared trips. Each saves one multi-day itinerary, sees the modal once and can dismiss it, reload, log a ride and reopen the map. Shared trips remain read-only.
- Exercise two simultaneous creates, same-key retries, changed payloads, provider failure, stale leases, post-save failure, deletion and a second device. Assert at most one free trip and no extra provider work on denied requests.
- Test direct API edits, supplied geometry, day changes, rollback, chat and standalone planning. Verify normal journal edits and revision conflicts still work.
- Test Stripe in test mode with successful upgrade, canceled checkout, delayed, duplicate and invalid events, renewal and expiry. Verify no duplicate user or lost invitations. Check legacy paid users and admin trip management.
- Run pnpm generate:types after schema changes, pnpm generate:importmap after component changes, pnpm exec tsc --noEmit and focused integration and browser tests. Deploy server capabilities and indexes first, then enable the UI after checking the recurring price and webhook configuration. Keep the free trip readable during billing outages.
