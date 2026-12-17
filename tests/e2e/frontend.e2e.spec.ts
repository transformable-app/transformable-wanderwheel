import { test, expect } from '@playwright/test'
import fixture from '../../docs/wanderwheel-day.example.json' with { type: 'json' }

test('the sample journal works on mobile without a traveler account', async ({ page }) => {
  await page.route('**/api/users/me', (r) => r.fulfill({ json: { user: null } }))
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('http://localhost:3000')
  await expect(page).toHaveTitle(/Wanderwheel/)
  await expect(page.locator('h1')).toContainText('Tacoma')
  await expect(page.getByText('Chicago, IL', { exact: true })).toBeVisible()
  const location = page.locator('.hero > span strong')
  await expect(location).toHaveText('The Loop')
  await page.locator('.strip button').nth(2).click()
  await expect(location).toHaveText('Lake Mendota')
  await page.locator('.strip button').nth(1).click()
  await expect(location).toHaveText('The Loop')
  await page.screenshot({ path: test.info().outputPath('journal.png'), fullPage: true })
  await page.getByRole('button', { name: 'Log ride', exact: true }).click()
  await page.getByLabel('Ride name').fill('Lakefront spin')
  await page.getByLabel('Distance (mi)').fill('5')
  await page.getByRole('button', { name: 'Start ride timer' }).click()
  await page.getByRole('button', { name: /Finish & review/ }).click()
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.reload()
  await page.getByRole('navigation').getByText('Logbook').click()
  await expect(page.getByRole('dialog')).toContainText('Lakefront spin')
  await expect(page.getByRole('dialog')).toContainText('14.2 mi')
  await page.keyboard.press('Escape')
  await page.getByRole('tab', { name: 'Route' }).click()
  await page.getByRole('button', { name: 'Zoom in' }).click()
  await page.getByRole('navigation').getByText('Explore').click()
  await page.getByRole('tab', { name: 'Trails' }).click()
  await expect(page.getByRole('dialog')).toContainText('Lakefront Trail North')
})
test('a signed-in traveler sees their trip and sends a stop to the mobile API', async ({
  page,
}) => {
  const trip = {
    ...fixture.trip,
    id: 'private',
    origin: 'Cleveland',
    days: [fixture.day],
    originPoint: [-81.69, 41.5],
  }
  await page.route('**/api/users/me', (r) =>
    r.fulfill({ json: { user: { roleNames: ['Customer'] } } }),
  )
  await page.route('https://**/*', (r) => r.abort())
  await page.route('**/api/mobile/v1/**', (r) => {
    const url = new URL(r.request().url())
    if (url.pathname.endsWith('/nearby'))
      return r.fulfill({ status: 503, json: { error: { code: 'UNAVAILABLE' } } })
    const data = url.pathname.endsWith('/trips')
      ? { docs: [trip] }
      : url.pathname.endsWith('/private')
        ? trip
        : url.pathname.includes('/days/')
          ? fixture
          : { docs: [], rideCount: 0, totalRideDistanceM: 0 }
    return r.fulfill({ json: data })
  })
  await page.goto('http://localhost:3000')
  await expect(page.locator('h1')).toContainText('Cleveland')
  await page.getByRole('button', { name: 'Add stop' }).click()
  await page.getByLabel('Place', { exact: true }).fill('Museum')
  const write = page.waitForRequest('**/api/mobile/v1/trips/private/stops')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  expect((await write).postDataJSON()).toMatchObject({
    name: 'Museum',
    dayId: 'day-chicago',
    scheduledAt: '2026-06-16T17:00:00.000Z',
  })
})

test('mobile chat widget stays above the tab bar', async ({ page }) => {
  const trip = {
    ...fixture.trip,
    id: 'private',
    origin: 'Cleveland',
    days: [fixture.day],
    planningDays: [{ ...fixture.day, label: 'Day 1 via Lakefront Park' }],
    originPoint: [-81.69, 41.5],
  }
  await page.route('**/api/users/me', (r) =>
    r.fulfill({ json: { user: { roleNames: ['Customer'] } } }),
  )
  await page.route('https://**/*', (r) => r.abort())
  await page.route('**/api/mobile/v1/**', (r) => {
    const url = new URL(r.request().url())
    if (url.pathname.endsWith('/plan/versions'))
      return r.fulfill({ json: { revision: 1, versions: [] } })
    const data = url.pathname.endsWith('/trips')
      ? { docs: [trip] }
      : url.pathname.endsWith('/private')
        ? trip
        : url.pathname.includes('/days/')
          ? fixture
          : { docs: [], rideCount: 0, totalRideDistanceM: 0 }
    return r.fulfill({ json: data })
  })
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('http://localhost:3000')
  await expect(page.locator('h1')).toContainText('Day 1 via Lakefront Park')
  const nav = page.getByRole('navigation')
  const chat = page.locator('.plan-chat')
  await expect(chat).toBeVisible()
  const navBox = (await nav.boundingBox())!
  // The collapsed bar must not cover the fixed bottom tab bar.
  let box = (await chat.boundingBox())!
  expect(box.y + box.height).toBeLessThanOrEqual(navBox.y)
  await page.locator('.plan-chat-bar').click()
  await expect(page.locator('#plan-chat-content')).toBeVisible()
  // The expanded panel must still leave the tabs visible and tappable.
  box = (await chat.boundingBox())!
  expect(box.y + box.height).toBeLessThanOrEqual(navBox.y)
  // With the chat expanded, a tab is still tappable and opens its panel.
  await nav.getByRole('button', { name: 'Logbook' }).click()
  await expect(page.getByRole('dialog', { name: 'Logbook' })).toBeVisible()
})

test('trip banner opens plans and updates and remembers the journal theme', async ({ page }) => {
  await page.route('**/api/users/me', (r) => r.fulfill({ json: { user: null } }))
  await page.route('https://**/*', (r) => r.abort())
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.setViewportSize({ width: 375, height: 812 })
  await page.goto('http://localhost:3000')
  const hosting = page
    .getByRole('contentinfo')
    .getByRole('link', { name: 'Host with transformable.app' })
  await expect(hosting).toHaveAttribute('href', 'https://transformable.app/wanderwheel')
  await hosting.scrollIntoViewIfNeeded()
  await hosting.click({ trial: true })
  const banner = page.getByRole('complementary', { name: 'Trip start and updates' })
  await expect(banner).toContainText('June 15, 2026')
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  for (const name of ['Itinerary', 'Logbook']) {
    await banner.getByRole('button', { name }).click()
    await expect(page.getByRole('dialog', { name })).toBeVisible()
    await page.keyboard.press('Escape')
  }
  await page.getByRole('button', { name: 'Switch to light mode' }).click()
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
  await page.getByRole('button', { name: 'Switch to dark mode' }).click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
})

test('account checkout is above hosting and setup leads to sign in', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 })
  await page.route('**/api/users/me', (r) => r.fulfill({ json: { user: null } }))
  await page.route('https://**/*', (r) => r.abort())
  await page.route('**/api/wanderwheel/account', (r) =>
    r.fulfill({
      json:
        r.request().method() === 'GET'
          ? { url: 'https://buy.stripe.com/test_example' }
          : { email: 'guest@example.com' },
    }),
  )
  await page.route('https://buy.stripe.com/test_example', (r) =>
    r.fulfill({ body: 'Mock Stripe Checkout' }),
  )
  await page.goto('http://localhost:3000')
  const footer = page.getByRole('contentinfo')
  const checkout = footer.getByRole('button', { name: /Stripe Checkout/ })
  await expect(checkout).toBeVisible()
  expect((await checkout.boundingBox())!.y).toBeLessThan(
    (await footer.getByRole('link').boundingBox())!.y,
  )
  await checkout.click()
  await expect(page).toHaveURL('https://buy.stripe.com/test_example')
  await page.goto('http://localhost:3000/#setup=example')
  await page.getByLabel(/Choose a password/).fill('sample-password')
  await page.getByRole('button', { name: 'Create account' }).click()
  await expect(page.getByRole('dialog', { name: 'Sign in' })).toBeVisible()
})

test('signed-out signup handles unavailable checkout and retries from sign in', async ({
  page,
}) => {
  await page.route('**/api/users/me', (r) => r.fulfill({ json: { user: null } }))
  await page.route('https://**/*', (r) => r.abort())
  let available = false
  await page.route('**/api/wanderwheel/account', (r) =>
    available
      ? r.fulfill({ json: { url: 'https://buy.stripe.com/test_example' } })
      : r.fulfill({ status: 503 }),
  )
  await page.goto('http://localhost:3000')
  await expect(page.getByRole('contentinfo')).toContainText(
    'Paid trip planning is currently unavailable',
  )
  await expect(page.getByRole('button', { name: /Stripe Checkout/ })).toHaveCount(0)
  await page.getByRole('button', { name: 'Sign in' }).click()
  const dialog = page.getByRole('dialog')
  available = true
  await dialog.getByRole('button', { name: 'Check availability again' }).click()
  await expect(dialog.getByRole('button', { name: /Stripe Checkout/ })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(
    page.getByRole('contentinfo').getByRole('button', { name: /Stripe Checkout/ }),
  ).toBeVisible()
})

test('free follower registration signs in without Stripe and shows the sharing ID', async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 })
  await page.route('**/api/users/me', (r) => r.fulfill({ json: { user: null } }))
  await page.route('https://**/*', (r) => r.abort())
  await page.route('**/api/wanderwheel/account', (r) =>
    r.request().method() === 'GET'
      ? r.fulfill({ status: 503 })
      : r.fulfill({ json: { email: 'guest@example.com' } }),
  )
  await page.route('**/api/users/login', (r) => r.fulfill({ json: { user: { id: 'abc' } } }))
  await page.route('**/api/mobile/v1/trips?*', (r) =>
    r.fulfill({ json: { docs: [], followerId: '0123456789abcdef01234567' } }),
  )
  await page.goto('http://localhost:3000')
  await page.getByRole('button', { name: 'Create a free account' }).click()
  await page.getByLabel('Email', { exact: true }).fill('guest@example.com')
  await page.getByLabel(/Password \(at least/).fill('example-password')
  const registration = page.waitForRequest(
    (r) => r.url().endsWith('/api/wanderwheel/account') && r.method() === 'POST',
  )
  await page.getByRole('button', { name: 'Create account' }).click()
  expect((await registration).postDataJSON()).toMatchObject({
    plan: 'follower',
    email: 'guest@example.com',
  })
  await expect(page.getByRole('dialog')).toContainText('0123456789abcdef01234567')
  await expect(page.getByRole('button', { name: 'New trip' })).toHaveCount(0)
})

test('a private trip URL survives sign-in and reload without selecting another trip', async ({
  page,
}) => {
  let signed = false
  const slug = 'chicago-0123456789abcdef'
  const trip = {
    ...fixture.trip,
    id: 'requested',
    slug,
    days: [fixture.day],
    origin: 'Milwaukee',
    originPoint: [-87.9, 43],
  }
  const other = {
    ...trip,
    id: 'other',
    slug: 'other-fedcba9876543210',
    title: 'Other trip',
    origin: 'Detroit',
  }
  await page.route('https://**/*', (r) => r.abort())
  await page.route('**/api/users/me', (r) =>
    r.fulfill({ json: { user: signed ? { id: 'member' } : null } }),
  )
  await page.route('**/api/users/login', (r) => {
    signed = true
    return r.fulfill({ json: { user: { id: 'member' } } })
  })
  await page.route('**/api/mobile/v1/**', (r) => {
    const url = new URL(r.request().url())
    return r.fulfill({
      json: url.pathname.endsWith('/trips')
        ? { docs: [other, { ...trip, slug: undefined }] }
        : url.pathname.endsWith('/requested')
          ? trip
          : url.pathname.endsWith('/other')
            ? other
            : url.pathname.includes('/days/')
              ? fixture
              : { docs: [], rideCount: 0, totalRideDistanceM: 0 },
    })
  })
  await page.route('**/api/wanderwheel/preview/*', (r) =>
    r.request().url().endsWith(slug)
      ? r.fulfill({ json: { origin: 'Milwaukee', destination: 'Chicago', scene: 2, variation: 0 } })
      : r.fulfill({ status: 404 }),
  )
  await page.goto('http://localhost:3000/trips/' + slug)
  await expect(page.locator('.hero')).toContainText('Milwaukee')
  await expect(page.getByText('Follow this trip for free')).toBeVisible()
  await expect(page.locator('time,.trip-banner,.strip,.spread,footer,nav')).toHaveCount(0)
  await expect(page.locator('body')).not.toContainText('June')
  await expect(page.locator('body')).not.toContainText('miles traveled')
  await page.getByRole('button', { name: 'Sign in to view trip' }).click()
  await page.getByLabel('Email', { exact: true }).fill('guest@example.com')
  await page.getByLabel('Password', { exact: true }).fill('example-password')
  await page.getByRole('dialog').getByRole('button', { name: 'Sign in', exact: true }).click()
  await expect(page.locator('h1')).toContainText('Milwaukee')
  await page.reload()
  await expect(page.locator('h1')).toContainText('Milwaukee')
  await page.getByRole('button', { name: 'My trips' }).click()
  await page.getByRole('link', { name: 'Other trip' }).click()
  await expect(page).toHaveURL('http://localhost:3000/trips/' + other.slug)
  await expect(page.locator('h1')).toContainText('Detroit')
  await page.getByRole('button', { name: 'My trips' }).click()
  await page.getByRole('button', { name: trip.title }).click()
  await expect(page).toHaveURL('http://localhost:3000/trips/' + slug)
  await expect(page.locator('h1')).toContainText('Milwaukee')
  await page.goto('http://localhost:3000/trips/unknown-0123456789abcdef')
  await expect(page.getByText('Trip unavailable')).toBeVisible()
  await expect(page.locator('.hero')).toHaveCount(0)
})

test('mobile public link keeps the trip preview through free signup', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 })
  const url = 'http://localhost:3000/trips/tacoma-0123456789abcdef'
  await page.route('**/api/users/me', (r) => r.fulfill({ json: { user: null } }))
  await page.route('**/api/wanderwheel/preview/*', (r) =>
    r.fulfill({ json: { origin: 'Portland', destination: 'Tacoma', scene: 10, variation: 0 } }),
  )
  await page.route('**/api/wanderwheel/account', (r) =>
    r.fulfill({ json: { email: 'guest@example.com' } }),
  )
  await page.route('**/api/users/login', (r) => r.fulfill({ json: { user: { id: 'abc' } } }))
  await page.route('**/api/mobile/v1/trips?*', (r) =>
    r.fulfill({ json: { docs: [], followerId: '0123456789abcdef01234567' } }),
  )
  await page.goto(url)
  await page.getByRole('button', { name: 'Create a free account' }).click()
  await expect(page.getByRole('dialog')).toContainText('Tacoma')
  await page.getByLabel('Email', { exact: true }).fill('guest@example.com')
  await page.getByLabel(/Password \(at least/).fill('example-password')
  await page.getByRole('button', { name: 'Create account' }).click()
  await expect(page.locator('.preview-offer')).toContainText('0123456789abcdef01234567')
  await expect(page.locator('.hero')).toContainText('Portland')
  await expect(page.locator('time,.strip,.spread,footer,nav')).toHaveCount(0)
  await expect(page).toHaveURL(url)
})

test('an owner invites a free editor who updates the shared trip', async ({ page }) => {
  const origin = process.env.WW_E2E_ORIGIN || 'http://localhost:3000'
  const trip = {
    ...fixture.trip,
    id: 'b'.repeat(24),
    slug: 'family-abcdef1234567890',
    originPoint: [-81, 41],
    days: [fixture.day],
    members: [],
    status: 'active',
  }
  let joined = false,
    guestSession = false
  await page.route('**/api/users/me', (r) =>
    r.fulfill({ json: { user: { id: guestSession ? 'editor' : 'owner' } } }),
  )
  await page.route('https://**/*', (r) => r.abort())
  await page.route('**/api/mobile/v1/**', async (r) => {
    const request = r.request()
    const path = new URL(request.url()).pathname
    if (path.endsWith('/invite-email')) {
      expect(request.postDataJSON()).toEqual({ email: 'guest@example.com', role: 'editor' })
      return r.fulfill({ json: { sent: true } })
    }
    if (path.endsWith('/invite-redeem')) {
      expect(request.postDataJSON()).toEqual({ token: 'single-use' })
      joined = true
      trip.myRole = 'editor'
      return r.fulfill({ json: { ok: true, role: 'editor', tripId: trip.id } })
    }
    const json = path.endsWith('/invites')
      ? []
      : path.endsWith('/trips')
        ? { docs: [trip], followerId: joined ? 'editor' : undefined }
        : path.endsWith(trip.id)
          ? trip
          : path.includes('/days/')
            ? { ...fixture, trip }
            : { docs: [] }
    return r.fulfill({ json })
  })
  await page.goto(origin)
  await page.getByRole('button', { name: 'Trip access' }).click()
  await page.getByLabel('Invite access').selectOption('editor')
  await page.getByLabel('Guest email').fill('guest@example.com')
  await page.getByRole('button', { name: 'Send invite' }).click()
  await expect(page.getByText('Invite sent to guest@example.com.')).toBeVisible()
  guestSession = true
  await page.goto(
    origin +
      '/trips/' +
      trip.slug +
      '?trip=' +
      trip.id +
      '&invite=single-use&email=guest@example.com',
  )
  await expect(page).toHaveURL(origin + '/trips/' + trip.slug)
  await page.getByRole('button', { name: 'My trips' }).click()
  await expect(page.getByRole('button', { name: 'Delete trip' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Update trip progress' }).click()
  await page.getByLabel('Miles traveled').fill('10')
  const patch = page.waitForRequest(
    (req) => req.method() === 'PATCH' && req.url().endsWith(trip.id),
  )
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  expect((await patch).postDataJSON()).toMatchObject({ traveledDistanceM: 16093 })
})
