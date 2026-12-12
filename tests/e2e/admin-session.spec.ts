import { expect, test } from '@playwright/test'

test('only offers session retry after a connectivity failure', async ({
  page,
}) => {
  let fail = true
  await page.route('**/api/admin/events', (route) =>
    fail ? route.abort() : route.fulfill({ status: 401 }),
  )
  await page.goto('/admin')
  const dialog = page.getByRole('dialog', { name: 'Verbindungsfehler' })
  await expect(dialog).toBeVisible()
  fail = false
  await dialog.getByRole('button', { name: 'Erneut versuchen' }).click()
  await expect(page.getByLabel('Administratorpasswort')).toBeVisible()
  await expect(
    page.getByRole('button', { name: 'Sitzung prüfen' }),
  ).toHaveCount(0)
  await expect(dialog).toHaveCount(0)
})
