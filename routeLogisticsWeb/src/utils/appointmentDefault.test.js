import { test } from 'node:test';
import assert from 'node:assert/strict';
import { appointmentDefault } from './appointmentDefault.js';

const company = { timeZone: 'America/Los_Angeles', businessHours: { monday: { open: '09:00', close: '17:00' }, tuesday: { open: '09:00', close: '17:00' }, wednesday: { open: '09:00', close: '17:00' }, thursday: { open: '09:00', close: '17:00' }, friday: { open: '09:00', close: '17:00' }, saturday: { closed: true }, sunday: { closed: true }, closedDates: ['2026-12-25'] } };
test('new appointment starts at the next full company-local hour', () => {
  assert.deepEqual(appointmentDefault(company, new Date('2026-12-22T16:15:00Z')), { date: '2026-12-22', time: '09:00' });
  assert.deepEqual(appointmentDefault(company, new Date('2026-12-22T17:31:00Z')), { date: '2026-12-22', time: '10:00' });
  assert.deepEqual(appointmentDefault(company, new Date('2026-12-22T18:05:00Z')), { date: '2026-12-22', time: '11:00' });
});
test('default respects duration, closed dates, weekends and daylight saving', () => {
  assert.deepEqual(appointmentDefault(company, new Date('2026-12-25T01:40:00Z')), { date: '2026-12-28', time: '09:00' });
  assert.deepEqual(appointmentDefault(company, new Date('2026-12-22T23:31:00Z'), 2), { date: '2026-12-23', time: '09:00' });
  assert.deepEqual(appointmentDefault(company, new Date('2026-03-09T15:15:00Z')), { date: '2026-03-09', time: '09:00' });
});
