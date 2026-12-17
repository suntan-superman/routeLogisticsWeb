const { test, expect } = require('@playwright/test');

test('calendar events and current-time line share the rendered time grid at desktop widths', async ({ page }) => {
  await page.goto('/tests/syncfusion/fixture.html', { waitUntil: 'domcontentloaded' });
  const schedule = page.locator('.custom-schedule.e-schedule');
  await expect(schedule).toBeVisible();
  for (const viewport of [{ width: 1366, height: 768 }, { width: 1920, height: 1080 }]) {
    await page.setViewportSize(viewport);
    for (const view of ['Day', 'Week', 'Work Week']) {
      await schedule.getByRole('button', { name: view, exact: true }).click();
      const selector = view === 'Day' ? '.e-day-view' : view === 'Week' ? '.e-week-view' : '.e-work-week-view';
      await expect(schedule.locator(selector)).toBeVisible();
      const positions = await schedule.evaluate(root => {
        const cells = [...root.querySelectorAll('.e-time-cells-wrap .e-time-cells')];
        const event = name => [...root.querySelectorAll('.e-appointment')].find(node => node.textContent.includes(name));
        const top = node => node?.getBoundingClientRect().top;
        const height = node => node?.getBoundingClientRect().height;
        const appointment = (name, hourIndex, durationHours) => ({ name, eventTop: top(event(name)), gridTop: top(cells[hourIndex]) - height(cells[hourIndex]), eventHeight: height(event(name)), gridHeight: height(cells[hourIndex]) * 2 * durationHours });
        const now = new Date(), line = root.querySelector('.e-current-timeline');
        return { cellCount: cells.length, rows: [appointment('Nine oclock alignment', 3, 1), appointment('Eleven oclock alignment', 5, 0.5), appointment('Ninety minute alignment', 7, 1.5), appointment('Concurrent alignment', 7, 1)], lineTop: top(line), expectedLineTop: top(cells[0]) - height(cells[0]) + ((now.getHours() - 6) * 60 + now.getMinutes()) / 60 * height(cells[0]) * 2 };
      });
      expect(positions.cellCount, `${view} has hourly gutter cells`).toBeGreaterThanOrEqual(15);
      for (const row of positions.rows) {
        expect(Math.abs(row.eventTop - row.gridTop), `${view} ${row.name} starts at its grid boundary`).toBeLessThanOrEqual(4);
        expect(Math.abs(row.eventHeight - row.gridHeight), `${view} ${row.name} occupies the right duration`).toBeLessThanOrEqual(6);
      }
      if (positions.lineTop !== undefined && positions.expectedLineTop !== undefined) expect(Math.abs(positions.lineTop - positions.expectedLineTop), `${view} current time aligns with the grid`).toBeLessThanOrEqual(5);
    }
  }
});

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
