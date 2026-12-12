import { test, expect, signIn } from './support/fixtures.js';

test('Dispatch and Team Locations list preferences persist for one signed-in user', async ({ page, scenario }) => {
  await signIn(page, scenario.accounts.manager);
  await page.goto('/dispatch');
  await page.getByLabel('Service date', { exact: true }).fill(scenario.jobDate);
  await expect(page.getByRole('button', { name: 'Collapse job and team lists' })).toBeVisible();
  await page.getByRole('button', { name: 'Collapse job and team lists' }).click();
  await expect(page.getByRole('button', { name: 'Expand job and team lists' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('button', { name: 'Expand job and team lists' })).toBeVisible();
  const key = `rl-map-layout:dispatch:${scenario.accounts.manager.uid}:${scenario.ids.companyId}`;
  expect(await page.evaluate(key => JSON.parse(localStorage.getItem(key)), key)).toMatchObject({ listOpen: false });

  await page.goto('/team-locations');
  await expect(page.getByRole('button', { name: 'Collapse team list' })).toBeVisible();
  await page.getByRole('button', { name: 'Collapse team list' }).click();
  await page.reload();
  await expect(page.getByRole('button', { name: 'Expand team list' })).toBeVisible();
  await page.setViewportSize({ width: 390, height: 700 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false);

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.getByRole('button', { name: 'Sign out', exact: true }).click();
  await signIn(page, scenario.accounts.owner);
  await page.goto('/dispatch');
  await expect(page.getByRole('button', { name: 'Collapse job and team lists' })).toBeVisible();
});
