const test = require('node:test');
const assert = require('node:assert/strict');
const { planFor, COMPANY_ID, BATCH } = require('./bls-demo-data');

test('BLS demonstration plan is isolated, fictional, repeatable and dense on dispatch day', () => {
  const instant = new Date('2026-12-11T21:00:00Z');
  const a = planFor(instant, 'owner'), b = planFor(instant, 'owner');
  assert.deepEqual(a, b);
  assert.equal(a.customers.length, 50);
  assert.equal(a.jobs.length, 150);
  assert.equal(new Set(a.customers.map(row => row.data.email)).size, 50);
  for (const row of [...a.customers, ...a.jobs]) {
    assert.equal(row.data.companyId, COMPANY_ID);
    assert.equal(row.data.demoBatchId, BATCH);
    assert.equal(row.data.syntheticTestData, true);
  }
  assert.ok(a.customers.every(row => row.data.email.endsWith('@example.invalid') && row.data.phone === ''));
  assert.ok(a.customers.filter(row => row.data.serviceProperties.length > 1).length >= 5);
  assert.ok(a.customers.flatMap(row => row.data.serviceProperties).every(row => row.syntheticLocation === true));
  const week = a.jobs.filter(row => row.data.date >= a.representativeWeek.start && row.data.date <= a.representativeWeek.end);
  assert.equal(week.length, 42);
  const dispatch = week.filter(row => row.data.date === a.representativeWeek.dispatchDay);
  assert.equal(dispatch.length, 14);
  assert.equal(dispatch.filter(row => row.data.assignedTo === 'bls_demo_tech_member_001').length, 6);
  assert.equal(a.jobs.filter(row => row.data.appointmentKind === 'estimate_visit').length, 18);
  assert.equal(a.jobs.filter(row => row.data.appointmentKind === 'service').length, 132);
  assert.equal(a.jobs.filter(row => row.data.status === 'completed').length, 90);
  assert.ok(a.jobs.every(row => a.customers.some(customer => customer.id === row.data.customerId && customer.data.serviceProperties.some(property => property.id === row.data.servicePropertyId))));
});
