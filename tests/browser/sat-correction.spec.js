import { test, expect, signIn } from './support/fixtures.js';

test('PW-SAT-01 customer detail tabs keep customer and property context visible', async ({ page, scenario }) => {
  await scenario.seedPropertyProfile();
  await signIn(page, scenario.accounts.owner);
  await page.goto('/customers');

  const row = page.getByRole('row').filter({ has: page.getByText(scenario.customerName, { exact: true }) });
  await row.getByRole('button', { name: `View customer: ${scenario.customerName}` }).click();
  const detail = page.getByRole('dialog', { name: 'Customer Details' });
  const tabs = detail.getByRole('tablist', { name: 'Customer detail sections' });
  await expect(detail.locator('h3').first()).toHaveText(scenario.customerName);
  await expect(tabs.getByRole('tab')).toHaveCount(4);
  await expect(detail.getByRole('tab', { name: 'Overview' })).toHaveAttribute('aria-selected', 'true');
  await expect(detail.getByText('Customer address (separate from service properties)')).toBeVisible();
  await expect(detail.getByText('Recorded appointments')).toBeVisible();
  await expect(detail.locator('dt', { hasText: 'Recorded appointments' }).locator('xpath=following-sibling::dd')).toHaveText('2');
  await expect(detail.locator('dt', { hasText: 'Last completed service' }).locator('xpath=following-sibling::dd')).not.toHaveText(/Loading|Unavailable|No completed service/);

  await tabs.getByRole('tab', { name: 'Properties' }).click();
  await expect(detail.getByText(/saved service properties/)).toBeVisible();
  await expect(detail.getByRole('button', { name: /Add service property/i })).toBeVisible();
  const panel = detail.getByRole('tabpanel', { name: 'Properties customer details' });
  await panel.evaluate(element => { element.scrollTop = element.scrollHeight; });
  await expect(detail.locator('h3').first()).toBeVisible();
  await expect(tabs).toBeVisible();
  await expect(detail.getByRole('button', { name: 'Close', exact: true }).last()).toBeVisible();

  await tabs.getByRole('tab', { name: 'Communications' }).click();
  await expect(detail.getByText(/Invoice reminder email consent:/)).toBeVisible();
  await tabs.getByRole('tab', { name: 'Administration' }).click();
  await expect(detail.getByText(/Customer lifecycle/)).toBeVisible();
  await expect(detail.getByRole('button', { name: /Add service property/i, includeHidden: true })).toBeHidden();
  await tabs.getByRole('tab', { name: 'Administration' }).press('ArrowRight');
  await expect(tabs.getByRole('tab', { name: 'Overview' })).toHaveAttribute('aria-selected', 'true');
  await detail.getByRole('button', { name: 'Close', exact: true }).last().click();
  await expect(detail).toHaveCount(0);
});

test('PW-SAT-02 dispatch table opens five-tab job details without losing record identity', async ({ page, scenario }) => {
  await signIn(page, scenario.accounts.manager);
  await page.goto('/dispatch');
  await page.getByLabel('Service date', { exact: true }).fill(scenario.jobDate);
  const row = page.getByRole('row').filter({ hasText: scenario.jobTitle }).filter({ hasText: scenario.customerName });
  await expect(row).toBeVisible();
  await row.getByRole('button', { name: 'Details', exact: true }).click();
  const detail = page.getByRole('dialog', { name: `${scenario.customerName} · ${scenario.jobTitle}` });
  const tabs = detail.getByRole('tablist', { name: 'Dispatch job detail sections' });
  await expect(tabs.getByRole('tab')).toHaveCount(5);
  for (const name of ['Property', 'Service', 'Photos', 'History', 'Overview']) {
    await tabs.getByRole('tab', { name }).click();
    await expect(detail.getByRole('tabpanel', { name: `${name} dispatch job details` })).toBeVisible();
    await expect(detail.getByRole('heading', { name: `${scenario.customerName} · ${scenario.jobTitle}` })).toBeVisible();
  }
  await detail.getByRole('button', { name: 'Close details' }).click();
  await expect(detail).toHaveCount(0);
  await expect(row).toBeVisible();
});

test('PW-SAT-03 ready-to-invoice jobs retain the authoritative customer price', async ({ page, scenario }) => {
  await scenario.setCompletedJobPrice(75);
  await signIn(page, scenario.accounts.owner);
  await page.goto('/jobs');
  const completed = page.getByRole('row').filter({ hasText: scenario.completedServiceType });
  const unpriced = page.getByRole('row').filter({ hasText: scenario.jobTitle });
  await expect(completed).toContainText('$75.00');
  await expect(unpriced).toContainText('Price unavailable');
  await page.getByRole('button', { name: 'Review jobs to invoice' }).click();
  await expect(page).toHaveURL(/attention=invoice/);
  await expect(completed).toContainText('$75.00');
  await expect(unpriced).toHaveCount(0);
});
