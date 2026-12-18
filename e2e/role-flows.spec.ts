import { expect, test, type Page } from '@playwright/test'

const PASSWORD = 'password123'

async function login(page: Page, email: string, home: string) {
  await page.goto('/login')
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD)
  await page.getByRole('button', { name: 'Log in', exact: true }).click()
  await page.waitForURL((url) => url.pathname.startsWith(home), { timeout: 60_000 })
}

async function expectPageLoads(page: Page, path: string) {
  const response = await page.goto(path)
  expect(response?.status(), `${path} status`).toBeLessThan(400)
  await expect(page.getByRole('main')).toBeVisible()
  await expect(page.getByText(/something went wrong|application error/i)).toHaveCount(0)
}

const ROLES = [
  {
    role: 'customer',
    email: 'customer@foodcycle.id',
    home: '/home',
    pages: ['/home', '/explore', '/orders', '/donations', '/profile'],
  },
  {
    role: 'restaurant',
    email: 'restaurant@foodcycle.id',
    home: '/restaurant',
    pages: ['/restaurant', '/restaurant/listings', '/restaurant/orders'],
  },
  {
    role: 'institution',
    email: 'institution@foodcycle.id',
    home: '/institution',
    pages: ['/institution', '/institution/donations'],
  },
  {
    role: 'courier',
    email: 'courier@foodcycle.id',
    home: '/courier',
    pages: ['/courier'],
  },
  {
    role: 'admin',
    email: 'admin@foodcycle.id',
    home: '/admin',
    pages: ['/admin', '/admin/restaurants', '/admin/institutions', '/admin/couriers'],
  },
] as const

for (const account of ROLES) {
  test(`${account.role} can log in and open their pages`, async ({ page }) => {
    await login(page, account.email, account.home)
    for (const path of account.pages) await expectPageLoads(page, path)
  })
}

test('a guest is sent to login from a protected page', async ({ page }) => {
  await page.goto('/admin')
  await expect(page).toHaveURL(/\/login/)
})

test('urgent donation board shows on explore', async ({ page }) => {
  await login(page, 'customer@foodcycle.id', '/home')
  await page.goto('/explore')
  await expect(page.getByText('Urgensi Donasi')).toBeVisible()
  await page.getByRole('button', { name: /Tinggi/ }).click()
  await expect(page.getByText('porsi dibutuhkan').first()).toBeVisible()
})
