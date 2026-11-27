import test from 'node:test';
import assert from 'node:assert/strict';
import { inactivityState, INACTIVITY_TIMEOUT_MS, INACTIVITY_REMINDER_MS, INACTIVITY_WARNING_MS } from './sessionInactivity.js';

test('inactivity warning starts 30 minutes before the three-hour sign-out', () => {
  const start = 1000;
  assert.equal(inactivityState(start, start + INACTIVITY_TIMEOUT_MS - INACTIVITY_WARNING_MS - 1).reminder, -1);
  assert.deepEqual(inactivityState(start, start + INACTIVITY_TIMEOUT_MS - INACTIVITY_WARNING_MS), { expired: false, reminder: 0, minutesLeft: 30 });
  assert.equal(inactivityState(start, start + INACTIVITY_TIMEOUT_MS - INACTIVITY_WARNING_MS + INACTIVITY_REMINDER_MS).reminder, 1);
  assert.equal(inactivityState(start, start + INACTIVITY_TIMEOUT_MS - INACTIVITY_REMINDER_MS).reminder, 5);
});

test('three-hour expiry is exact and a renewed activity timestamp restarts the clock', () => {
  const start = 1000;
  assert.equal(inactivityState(start, start + INACTIVITY_TIMEOUT_MS - 1).expired, false);
  assert.equal(inactivityState(start, start + INACTIVITY_TIMEOUT_MS).expired, true);
  assert.equal(inactivityState(start + INACTIVITY_TIMEOUT_MS - 1000, start + INACTIVITY_TIMEOUT_MS).reminder, -1);
});
