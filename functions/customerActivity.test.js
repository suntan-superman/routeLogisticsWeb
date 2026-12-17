const { test } = require('node:test');
const assert = require('node:assert/strict');
const { summarizeCustomerActivity } = require('./shared/customerActivity');

test('customer activity counts eight properties and latest completed service across them', () => {
  const jobs = Array.from({ length: 8 }, (_, index) => ({ id: String(index), servicePropertyId: `property-${index}`, date: `2026-12-${String(index + 10).padStart(2, '0')}`, status: index < 7 ? 'completed' : 'scheduled' }));
  jobs.push({ id: 'future', date: '2027-01-01', status: 'scheduled' });
  assert.deepEqual(summarizeCustomerActivity(jobs), { appointmentCount: 9, lastServiceDate: '2026-12-16' });
});

test('cancelled history is counted and deleted records are excluded', () => {
  assert.deepEqual(summarizeCustomerActivity([{ status: 'cancelled', date: '2026-12-20' }, { status: 'completed', date: '2026-12-17' }, { status: 'completed', date: '2026-12-21', deletedAt: '2026-12-22' }]), { appointmentCount: 2, lastServiceDate: '2026-12-17' });
  assert.deepEqual(summarizeCustomerActivity([]), { appointmentCount: 0, lastServiceDate: '' });
});
