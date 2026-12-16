const { test } = require('node:test');
const assert = require('node:assert/strict');
const { hash } = require('./security');
const { requireTechnicianOnDuty } = require('./shared/workDuty');

const actor = { role: 'technician', companyId: 'bls', uid: 'tech', memberId: 'member' };
const at = Date.parse('2026-12-14T17:00:00Z');
const path = `rlWorkShifts/${hash('bls:tech')}`;
const shift = (overrides = {}) => ({ companyId: 'bls', userId: 'tech', memberId: 'member', status: 'on-duty', trackingConsent: true, expiresAt: new Date(at + 3600000), ...overrides });
const database = row => ({ doc: name => ({ path: name, get: async () => {
  assert.equal(name, path);
  return { exists: !!row, get: key => row?.[key] };
} }) });

test('technician writes require the matching active company shift', async () => {
  await requireTechnicianOnDuty(database(shift()), actor, undefined, at);
  for (const row of [null, shift({ status: 'off-duty' }), shift({ trackingConsent: false }), shift({ expiresAt: new Date(at) }), shift({ companyId: 'acme' }), shift({ memberId: 'different' }), shift({ userId: 'different' })]) {
    await assert.rejects(requireTechnicianOnDuty(database(row), actor, undefined, at), error => error.code === 'failed-precondition' && /Start your work shift/.test(error.message));
  }
});
test('management writes remain independent of technician shift status', async () => {
  await requireTechnicianOnDuty(database(null), { ...actor, role: 'manager' }, undefined, at);
});
