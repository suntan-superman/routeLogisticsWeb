const { test, expect } = require('@playwright/test');

test('Route Logistics Scheduler displays fixture jobs and supports date, view and Today navigation @smoke', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/tests/syncfusion/fixture.html', { waitUntil: 'domcontentloaded' });
  const scheduler = page.locator('.e-schedule');
  await expect(scheduler).toBeVisible();
  await expect(scheduler.locator('.e-appointment').filter({ hasText: 'Synthetic HVAC Service - Synthetic Calendar Customer' })).toBeVisible();
  const range = scheduler.locator('.e-date-range');
  const initialRange = await range.innerText();
  await scheduler.getByRole('button', { name: 'Next' }).click();
  await expect(range).not.toHaveText(initialRange);
  await scheduler.getByRole('button', { name: 'Previous' }).click();
  await expect(range).toHaveText(initialRange);
  await scheduler.getByRole('button', { name: 'Today' }).click();
  await expect.poll(() => scheduler.evaluate(element => element.ej2_instances[0].selectedDate.toDateString()))
    .toBe(await page.evaluate(() => new Date().toDateString()));
  await scheduler.getByRole('button', { name: 'Week', exact: true }).click();
  await expect(scheduler.locator('.e-week-view')).toBeVisible();
  await scheduler.getByRole('button', { name: 'Work Week' }).click();
  await expect(scheduler.locator('.e-work-week-view')).toBeVisible();
  await scheduler.getByRole('button', { name: 'Month', exact: true }).click();
  await expect(scheduler.locator('.e-month-view')).toBeVisible();
  await scheduler.getByRole('button', { name: 'Agenda' }).click();
  await expect(scheduler.locator('.e-table-wrap.e-agenda-view')).toBeVisible();
  expect(errors).toEqual([]);
});

test('Route Logistics Scheduler appointment opens synthetic job details without changing records @smoke', async ({ page }) => {
  await page.goto('/tests/syncfusion/fixture.html', { waitUntil: 'domcontentloaded' });
  const appointment = page.locator('.e-schedule .e-appointment').filter({ hasText: 'Synthetic HVAC Service - Synthetic Calendar Customer' });
  await expect(appointment).toBeVisible();
  await appointment.click();
  await expect(page.getByRole('heading', { name: 'Job Details' })).toBeVisible();
  const details = page.locator('.fixed.inset-0');
  await expect(details.getByText('Synthetic Calendar Customer', { exact: true }).last()).toBeVisible();
  await expect(details.getByText('100 Test Street', { exact: true })).toBeVisible();
  await expect(details.getByText('Synthetic calendar fixture only.', { exact: true })).toBeVisible();
  await details.getByRole('button', { name: 'Close', exact: true }).last().click();
  await expect(page.getByRole('heading', { name: 'Job Details' })).toHaveCount(0);
});

test('Route Logistics regression environment has no Syncfusion license banner @license', async ({ page }) => {
  test.skip(process.env.RL_BROWSER_CALENDAR_LICENSE_CONFIGURED !== 'true', 'The repository has no authorized calendar license configured for this test run.');
  await page.goto('/tests/syncfusion/fixture.html', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('.sf-license-validation-banner, #js-licensing')).toHaveCount(0);
});
