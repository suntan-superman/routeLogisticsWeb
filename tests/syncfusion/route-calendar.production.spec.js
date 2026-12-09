const { test, expect } = require('@playwright/test');
test('Route Logistics production calendar route is read-only and respects sign-in protection @production', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/calendar', { waitUntil: 'domcontentloaded' });
  await expect(page).toHaveURL(/\/login(?:\?|$)/);
  await expect(page.locator('body')).toContainText(/Sign in|Log in|email/i);
  expect(errors).toEqual([]);
});
