import { it } from 'node:test';
import assert from 'node:assert/strict';
import { teamCounts } from './teamCounts.js';

it('counts active staff separately from the company owner and pending invitations', () => {
  assert.deepEqual(teamCounts([{ uid: 'owner', role: 'admin', status: 'active' }, { uid: 'manager', role: 'manager', status: 'active' }, { uid: 'tech', role: 'technician', status: 'active' }, { uid: 'pending', status: 'pending' }, { uid: 'former', status: 'inactive' }], 'owner'), { staff: 2, owners: 1, pending: 1 });
});
