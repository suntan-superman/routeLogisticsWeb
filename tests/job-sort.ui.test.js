const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createRequire } = require('node:module');

const web = createRequire(path.resolve(__dirname, '../routeLogisticsWeb/package.json'));
const { transformSync } = web('esbuild');
const source = fs.readFileSync(path.resolve(__dirname, '../routeLogisticsWeb/src/utils/jobSort.js'), 'utf8');
const moduleValue = { exports: {} };
new Function('module', 'exports', transformSync(source, { format: 'cjs' }).code)(moduleValue, moduleValue.exports);
const { compareJobs, defaultJobSortDirection } = moduleValue.exports;

const jobs = [
  { id: 'later', date: '2027-01-08', time: '15:00', serviceType: 'Lawn care', customerName: 'Alex', status: 'scheduled', assignedTo: 't1', assignedToName: 'Sam', totalCost: 9 },
  { id: 'earlier', date: '2027-01-07', time: '09:00', serviceType: 'Irrigation', customerName: 'Robin', status: 'completed', assignedTo: 't2', assignedToName: 'Jamie', totalCost: 120 },
  { id: 'same-day', date: '2027-01-08', time: '08:00', serviceType: 'Cleanup', customerName: 'Casey', status: 'scheduled', assignedTo: null, totalCost: 25 },
  { id: 'missing', date: '', time: '', serviceType: '', customerName: '', status: '', assignedTo: null, totalCost: null },
];
const ids = (key, direction) => [...jobs].sort((a, b) => compareJobs(a, b, key, direction, job => job.assignedToName)).map(job => job.id);

test('job sorting uses appointment date and time in both directions, keeping missing dates last', () => {
  assert.deepEqual(ids('date', 'desc'), ['later', 'same-day', 'earlier', 'missing']);
  assert.deepEqual(ids('date', 'asc'), ['earlier', 'same-day', 'later', 'missing']);
});

test('job sorting treats price numerically and uses displayed technician names', () => {
  assert.deepEqual(ids('cost', 'desc'), ['earlier', 'same-day', 'later', 'missing']);
  assert.deepEqual(ids('cost', 'asc'), ['later', 'same-day', 'earlier', 'missing']);
  assert.deepEqual(ids('assigned', 'asc'), ['earlier', 'later', 'missing', 'same-day']);
  assert.equal(defaultJobSortDirection('date'), 'desc');
  assert.equal(defaultJobSortDirection('customer'), 'asc');
});
