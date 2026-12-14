import { test, expect } from '@playwright/test'
import fixture from '../../docs/wanderwheel-day.example.json' with { type: 'json' }

test('the sample journal works on mobile without a traveler account', async ({ page }) => {
  await page.route('**/api/users/me', (r) => r.fulfill({ json: { user: null } }))
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('http://localhost:3000')
  await expect(page).toHaveTitle(/Wanderwheel/)
  await expect(page.locator('h1')).toContainText('Tacoma')
  await expect(page.getByText('Chicago, IL', { exact: true })).toBeVisible()
  await page.screenshot({ path: test.info().outputPath('journal.png'), fullPage: true })
  await page.getByRole('button', { name: 'Log ride', exact: true }).click()
  await page.getByLabel('Ride name').fill('Lakefront spin')
  await page.getByLabel('Distance (mi)').fill('5')
  await page.getByRole('button', { name: 'Start ride timer' }).click()
  await page.getByRole('button', { name: /Finish & review/ }).click()
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.reload()
  await page.getByRole('button', { name: 'Logbook' }).click()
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
