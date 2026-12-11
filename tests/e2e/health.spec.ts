import { expect, test } from '@playwright/test'

test('the migrated mobile frontend reaches Fastify through Vite', async ({
  page,
}) => {
  const responsePromise = page.waitForResponse('**/api/health')
  await page.goto('/')
  const response = await responsePromise
  expect(response.ok()).toBe(true)
  expect(await response.json()).toEqual({ status: 'ok' })
  await expect(
    page.getByRole('heading', { name: 'FRIEDL BIOS v1.95' }),
  ).toBeVisible()
  await expect(page.getByText('Server erreichbar')).toBeVisible()
})
