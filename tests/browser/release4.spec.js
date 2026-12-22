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
  await quick.getByRole('button', { name: /Quick Start/ }).click();
  await expect(quick.getByRole('button', { name: /Quick Start/ })).toHaveAttribute('aria-expanded', 'false');
  await page.reload();
  await expect(quick.getByRole('button', { name: /Quick Start/ })).toHaveAttribute('aria-expanded', 'false');
  await quick.getByRole('button', { name: /Quick Start/ }).click();
  await expect(quick.getByRole('link', { name: 'Customers' })).toHaveCount(0);
  await expect(mainNavigation.getByRole('link', { name: 'Customers' })).toBeVisible();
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

test('SAT-5 @smoke pricing columns align and Quick Start labels remain readable while editing', async ({ page, scenario }) => {
  await signIn(page, scenario.accounts.owner);
  await page.goto('/jobs');
  const quick = page.getByRole('region', { name: 'Quick Start' });
  await quick.getByRole('button', { name: 'Edit' }).click();
  await expect(quick.getByRole('link', { name: 'Customers' })).toBeVisible();
  expect(await quick.getByRole('link', { name: 'Customers' }).evaluate(node => node.scrollWidth <= node.clientWidth + 1)).toBe(true);
  await expect(quick.getByRole('button', { name: 'Move Customers up' })).toHaveAttribute('title', 'Move Customers up');
  const [shortcutBox, moveBox] = await Promise.all([quick.getByRole('link', { name: 'Customers' }).boundingBox(), quick.getByRole('button', { name: 'Move Customers up' }).boundingBox()]);
  expect(shortcutBox && moveBox && Math.abs(shortcutBox.y - moveBox.y)).toBeLessThan(3);
  await page.goto('/estimates');
  await page.getByRole('button', { name: '+ New Estimate' }).click();
  await page.getByRole('tab', { name: /Scope & Pricing/ }).click();
  const remove = page.getByRole('button', { name: 'Remove line 1' });
  await expect(remove).toHaveAttribute('title', 'Remove line 1');
  await expect(remove.locator('svg')).toHaveCount(1);
  for (const [width, height] of [[1366, 768], [1920, 1080]]) {
    await page.setViewportSize({ width, height });
    for (const [heading, field] of [['Quantity', 'Quantity for line 1'], ['Unit Price ($)', 'Unit price ($) for line 1'], ['Discount ($)', 'Discount ($) for line 1']]) {
      const label = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Pricing line items' }) }).locator('div.md\\:grid > span').filter({ hasText: heading }).first();
      const input = page.getByRole('spinbutton', { name: field });
      const [headBox, inputBox] = await Promise.all([label.boundingBox(), input.boundingBox()]);
      expect(headBox && inputBox && Math.abs(headBox.x - inputBox.x), `${heading} alignment at ${width}`).toBeLessThan(2);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
    await page.screenshot({ path: `test-results/sat5-pricing-${width}.png` });
  }
  await page.setViewportSize({ width: 390, height: 844 });
  for (const theme of ['light', 'dark']) {
    await selectValue(page.getByRole('combobox', { name: 'Appearance', exact: true }), theme);
    await expect(remove).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
  }
});
