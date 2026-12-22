# RevenueCat billing for Wanderwheel (Payload, Next.js and mobile)

Wanderwheel uses RevenueCat for hosted web checkout and native StoreKit / Google Play purchases across all three paid plans (**Monthly $4.99/mo**, **Annual $39.99/yr**, and **Lifetime $99.99 once**). **Payload decides what the account can access.** A checkout redirect, an SDK callback, or a locally cached purchase cannot grant access on its own.

## 1. Wanderwheel billing mapping

| Decision | Wanderwheel configuration |
| --- | --- |
| Account | Payload `users`, MongoDB ObjectId (`user.revenuecatId \|\| user.id`) |
| Entitlement | `wanderwheel_pro` (granted by Monthly, Annual, and Lifetime products) |
| Web products | `wanderwheel_monthly_499` ($4.99/mo), `wanderwheel_annual_3999` ($39.99/yr), `wanderwheel_lifetime_9999` ($99.99 once) |
| Native app IDs | `app.transformable.wanderwheel` (iOS bundle ID and Android package name) |
| Production origin | `https://wanderwheel.formable.app` |
| Web checkout | `GET /api/wanderwheel/checkout` (`?plan=monthly\|annual\|lifetime`) |
| Webhook | `POST /api/wanderwheel/revenuecat/webhook` |
| Free limits | 1 owned trip (`FREE_MAX_TRIPS = 1`); unlimited shared trips (member of trips you do not own) |
| Mobile session | `GET /api/mobile/v1/me` returning `revenuecatId`, `billingProducts`, `entitlements`, `isPro`, `freeLimits` |

Legacy paid Customer accounts, Stripe grants, and manual grants on `users.entitlements` are preserved. RevenueCat reconciliation only revokes grants whose `source` is `'revenuecat'`.

## 2. Server environment configuration

Configure an isolated sandbox environment before rolling out production:

```dotenv
# Template only. Replace every placeholder.
REVENUECAT_ENVIRONMENT=SANDBOX
REVENUECAT_PURCHASE_LINK=https://pay.rev.cat/sandbox/<generated-sandbox-token>/
# Optional per-plan purchase link overrides (fall back to REVENUECAT_PURCHASE_LINK):
# REVENUECAT_MONTHLY_PURCHASE_LINK=
# REVENUECAT_ANNUAL_PURCHASE_LINK=
# REVENUECAT_LIFETIME_PURCHASE_LINK=
REVENUECAT_WEBHOOK_SECRET=<random-shared-secret>
REVENUECAT_SECRET_API_KEY=<revenuecat-v1-server-key>
# Optional native store product ID overrides if they differ from the web product IDs:
# REVENUECAT_IOS_MONTHLY_PRODUCT_ID=
# REVENUECAT_IOS_ANNUAL_PRODUCT_ID=
# REVENUECAT_IOS_LIFETIME_PRODUCT_ID=
# REVENUECAT_ANDROID_MONTHLY_PRODUCT_ID=
# REVENUECAT_ANDROID_ANNUAL_PRODUCT_ID=
# REVENUECAT_ANDROID_LIFETIME_PRODUCT_ID=
```

Keep secrets out of git, browser bundles, Expo configuration, and logs. Map all variables in [docker-compose.yml](../docker-compose.yml) and recreate the `app` container after updating values:

```sh
docker compose up -d --no-deps --force-recreate app
```

## 3. Webhook & subscriber reconciliation

`POST /api/wanderwheel/revenuecat/webhook`:

1. Authenticates `Authorization: Bearer <REVENUECAT_WEBHOOK_SECRET>` using constant-time comparison.
2. Validates the JSON payload (`revenuecatWebhookInput`) and filters by `REVENUECAT_ENVIRONMENT` (`SANDBOX` or `PRODUCTION`), allowed product IDs (web + configured iOS/Android IDs), and supported RevenueCat event types.
3. Resolves exactly one Payload `users` document by `revenuecatId` or 24-hex ObjectId. Ambiguous or conflicting accounts return HTTP 200 `{ synced: false, reason: 'USER_NOT_FOUND' }`.
4. Reads live subscriber state from `GET https://api.revenuecat.com/v1/subscribers/<encoded-app-user-id>` using `REVENUECAT_SECRET_API_KEY` (`X-Is-Sandbox: true` in sandbox, `cache: 'no-store'`, 10s timeout).
5. Resolves the effective grant on entitlement `wanderwheel_pro`:
   - Allowed Lifetime product with `expires_date === null` -> `{ tier: 'lifetime', source: 'revenuecat', expiresAt: null }`.
   - Allowed Monthly/Annual product with a future `expires_date` -> `{ tier: 'pro', source: 'revenuecat', expiresAt }`.
   - Absent, unrecognized, or expired grant -> `{ tier: 'free', source: 'revenuecat', expiresAt: null }`, revoking only `'revenuecat'`-sourced grants and preserving `'stripe'` / `'manual'` grants.
6. Skips duplicate writes and treats upstream failures or malformed responses as HTTP 503 without modifying the user's current plan.

## 4. Native iOS and Android setup

1. Register iOS and Android apps (`app.transformable.wanderwheel`) in the same RevenueCat project as Web Billing.
2. Create App Store Connect and Google Play products for Monthly ($4.99), Annual ($39.99), and Lifetime ($99.99 non-consumable / one-time product), attach all three to the `wanderwheel_pro` entitlement, and place them in the current offering's `monthly`, `annual`, and `lifetime` packages.
3. Configure mobile public env vars from [apps/mobile/.env.example](../apps/mobile/.env.example):
   - `EXPO_PUBLIC_REVENUECAT_IOS_API_KEY`
   - `EXPO_PUBLIC_REVENUECAT_ANDROID_API_KEY`
   - `EXPO_PUBLIC_REVENUECAT_TEST_STORE_KEY` (used only in `__DEV__` builds when starting with `test_`)
   - `EXPO_PUBLIC_REVENUECAT_ORIGIN` (defaults to `https://wanderwheel.formable.app`; billing controls stay hidden in demo mode or against untrusted self-hosted servers)
4. Install native pods when building iOS:

```sh
cd apps/mobile/ios && pod install
```

## 5. Checkout diagnostics

| Signal | Meaning and next check |
| --- | --- |
| `RC01` | Missing purchase link (`REVENUECAT_PURCHASE_LINK` or plan-specific link). |
| `RC02` | Invalid purchase link URL or customer ID. Must be `https://pay.rev.cat/<token>` or `/sandbox/<token>`. |
| `RC03` | Missing `REVENUECAT_WEBHOOK_SECRET`. |
| `RC04` | Missing `REVENUECAT_SECRET_API_KEY`. |
| `RC05` | Sandbox purchase link configured while `REVENUECAT_ENVIRONMENT` is `PRODUCTION`. |
| HTTP 303 to `/?upgrade=...` | Signed-out session; user signs in or creates a free account and resumes checkout. |
| Webhook 401 / 400 / 503 | Auth mismatch, invalid schema, or missing server key / upstream subscriber read failure. |

## 6. Verification

```sh
pnpm exec vitest run tests/unit/wanderwheelPricing.spec.ts tests/unit/wanderwheelRevenueCat.spec.ts tests/unit/wanderwheelMobileSession.spec.ts tests/unit/wanderwheelStoreCheckout.spec.ts tests/unit/wanderwheelAccountRoutes.spec.ts
pnpm exec tsc --noEmit
pnpm --dir apps/mobile exec tsc --noEmit
```