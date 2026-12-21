import { test, expect, signIn } from './support/fixtures.js';
import { selectValue } from './support/select.js';

test('SAT-4 @smoke quick shortcuts persist without replacing authorized navigation', async ({ page, scenario }) => {
  await signIn(page, scenario.accounts.owner);
  await page.goto('/jobs');
  const quick = page.getByRole('region', { name: 'Quick Start' });
  const mainNavigation = page.getByRole('navigation');
  await expect(quick.getByRole('link', { name: 'Customers' })).toBeVisible();
  await expect(mainNavigation.getByRole('link', { name: 'Customers' })).toBeVisible();
  await quick.getByRole('button', { name: 'Edit' }).click();
  await quick.getByRole('button', { name: 'Remove Customers' }).click();
  await expect(quick.getByRole('link', { name: 'Customers' })).toHaveCount(0);
  await expect(mainNavigation.getByRole('link', { name: 'Customers' })).toBeVisible();
  await page.reload();
  await expect(quick.getByRole('link', { name: 'Customers' })).toHaveCount(0);
  await quick.getByRole('button', { name: /Quick Start/ }).click();
  await expect(quick.getByRole('button', { name: /Quick Start/ })).toHaveAttribute('aria-expanded', 'false');
  await page.reload();
  await expect(quick.getByRole('button', { name: /Quick Start/ })).toHaveAttribute('aria-expanded', 'false');
});

test('SAT-4 @smoke estimate workspace remains usable across desktop, tablet and phone widths', async ({ page, scenario }) => {
  await signIn(page, scenario.accounts.owner);
  await page.goto('/estimates');
  for (const [width, height, name] of [[1366, 768, 'desktop'], [1920, 1080, 'wide'], [768, 1024, 'tablet'], [390, 844, 'phone']]) {
    await page.setViewportSize({ width, height });
    await expect(page.getByRole('heading', { name: 'Estimate Management' })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), `${name} horizontal overflow`).toBe(true);
    await page.screenshot({ path: `test-results/sat4-estimates-${name}.png` });
  }
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.getByRole('button', { name: '+ New Estimate' }).click();
  const customer = page.getByRole('combobox', { name: 'Customer', exact: true });
  await selectValue(customer, scenario.ids.customerId);
  await selectValue(customer, '');
  const address = page.getByRole('textbox', { name: 'Address', exact: true });
  await expect(address).toHaveValue('');
  await address.fill('Synthetic prospect address');
  await selectValue(customer, scenario.ids.customerId);
  await selectValue(customer, '');
  await expect(address).toHaveValue('Synthetic prospect address');
});
