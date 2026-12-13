const { test, expect, signIn } = require('./support/fixtures.js');

test('Jobs grid headers toggle sorting and retain the chosen direction after reload', async ({ page, scenario }) => {
  await signIn(page, scenario.accounts.owner);
  await page.goto('/jobs');
  const customer = page.locator('th').filter({ has: page.getByRole('button', { name: /^Sort by Customer, / }) });
  const schedule = page.locator('th').filter({ has: page.getByRole('button', { name: /^Sort by Schedule, / }) });
  await expect(schedule).toHaveAttribute('aria-sort', 'descending');
  await customer.getByRole('button', { name: 'Sort by Customer, ascending' }).click();
  await expect(customer).toHaveAttribute('aria-sort', 'ascending');
  await customer.getByRole('button', { name: 'Sort by Customer, descending' }).click();
  await expect(customer).toHaveAttribute('aria-sort', 'descending');
  await page.reload();
  await expect(customer).toHaveAttribute('aria-sort', 'descending');
  await page.getByRole('button', { name: 'Reset filters' }).click();
  await expect(schedule).toHaveAttribute('aria-sort', 'descending');
});
