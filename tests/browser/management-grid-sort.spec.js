const { test, expect, signIn } = require('./support/fixtures.js');

test('Customers, Estimates, and Invoices retain sortable column direction independently', async ({ page, scenario }) => {
  await signIn(page, scenario.accounts.owner);
  for (const [route, initial, reset] of [
    ['/customers', 'Customer', 'Customer'],
    ['/estimates', 'Created', 'Created'],
    ['/invoices', 'Customer', 'Customer'],
  ]) {
    await page.goto(route);
    const header = page.locator('th').filter({ has: page.getByRole('button', { name: /^Sort by Customer, / }) });
    const initialHeader = page.locator('th').filter({ has: page.getByRole('button', { name: new RegExp(`^Sort by ${initial}, `) }) });
    await expect(initialHeader).toHaveAttribute('aria-sort', route === '/customers' ? 'ascending' : route === '/estimates' ? 'descending' : 'none');
    await header.getByRole('button').click();
    await expect(header).toHaveAttribute('aria-sort', route === '/customers' ? 'descending' : 'ascending');
    await page.reload();
    await expect(header).toHaveAttribute('aria-sort', route === '/customers' ? 'descending' : 'ascending');
    await page.getByRole('button', { name: 'Reset filters' }).click();
    const resetHeader = page.locator('th').filter({ has: page.getByRole('button', { name: new RegExp(`^Sort by ${reset}, `) }) });
    await expect(resetHeader).toHaveAttribute('aria-sort', route === '/customers' ? 'ascending' : route === '/estimates' ? 'descending' : 'none');
  }
});
