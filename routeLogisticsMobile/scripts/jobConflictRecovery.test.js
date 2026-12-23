const { test } = require('node:test');
const assert = require('node:assert/strict');
const { reviewJobConflict, applyReviewedJobConflict } = require('../services/jobConflictRecoveryCore');

const JOB = 'rl_booking_61c912f1e3806a177477e5d8d3e3a8cd4136399e1b07ad97fcc5b0e235c872cd';
const EARLIER = 'f59db97c-a991-4f5a-9328-7ef912cff3e5';
const COMPLETION = '403db821-cdc0-45f4-97ff-289d712f0b10';
const claims = { companyId: 'demo', role: 'technician', membershipId: 'priya' };
const job = (changes = {}) => ({ id: JOB, companyId: 'demo', assignedTo: 'priya', status: 'scheduled', updatedAt: 'v2', workNotes: '', ...changes });
const queue = patch => [
  { id: EARLIER, kind: 'job', jobId: JOB, state: 'conflict', submittedAt: 1, attempts: 1, patch,
    expectedVersion: '2026-12-22T22:14:42.833Z', serverVersion: 'v2', server: { status: 'scheduled' } },
  { id: COMPLETION, kind: 'job', jobId: JOB, state: 'pending', attempts: 0, patch: { status: 'completed', actualWorkDone: 'Done' },
    versionDependency: EARLIER, expectedVersion: '2026-12-22T22:14:42.833Z' },
];

test('already satisfied mutation reconciles explicitly and releases the same completion identity', () => {
  const rows = queue({ notes: 'Saved technician work' });
  const review = reviewJobConflict(rows[0], rows[1], job({ workNotes: 'Saved technician work' }), claims, 'uid');
  assert.equal(review.allSatisfied, true);
  const result = applyReviewedJobConflict(rows, review, 'satisfied', null, 123);
  assert.equal(result.reconciled, true);
  assert.equal(rows[0].state, 'synced');
  assert.equal(rows[0].reconciliation, 'already-satisfied-after-explicit-review');
  assert.equal(rows[1].id, COMPLETION);
  assert.equal(rows[1].expectedVersion, 'v2');
  assert.equal(rows[1].versionDependency, EARLIER);
  assert.equal(rows.length, 2);
});

test('unsynchronized mutation preserves original operation, resubmits once, then completion follows ACK', () => {
  const rows = queue({ status: 'in-progress', notes: 'Saved technician work' });
  const review = reviewJobConflict(rows[0], rows[1], job(), claims, 'uid');
  assert.equal(review.allSatisfied, false);
  const result = applyReviewedJobConflict(rows, review, 'resubmit', 'new-operation', 123);
  assert.equal(result.reconciled, false);
  assert.equal(rows[0].state, 'discarded');
  assert.deepEqual(rows[0].patch, { status: 'in-progress', notes: 'Saved technician work' });
  assert.equal(rows[0].supersededBy, 'new-operation');
  assert.equal(rows[2].versionDependency, 'new-operation');
  assert.equal(rows[1].expectedVersion, 'v2');
  assert.equal(rows[1].submittedAt, undefined);
  assert.throws(() => applyReviewedJobConflict(rows, review, 'resubmit', 'another-operation'), /changed/);
  // Simulate the existing server's idempotent receipt and revision propagation.
  rows[1].state = 'synced'; rows[1].serverVersion = 'v3'; rows[2].expectedVersion = 'v3';
  assert.equal(rows[2].id, COMPLETION);
  assert.equal(rows[2].versionDependency, 'new-operation');
  assert.equal(rows.filter(row => row.patch?.status === 'completed').length, 1);
});

test('incompatible assignment or closed job retains the conflict and completion', () => {
  const rows = queue({ status: 'in-progress' });
  assert.throws(() => reviewJobConflict(rows[0], rows[1], job({ assignedTo: 'other' }), claims, 'uid'), /no longer assigned/);
  assert.throws(() => reviewJobConflict(rows[0], rows[1], job({ status: 'completed' }), claims, 'uid'), /management/);
  assert.equal(rows[0].state, 'conflict'); assert.equal(rows[1].state, 'pending');
  const backward = queue({ status: 'en-route' });
  assert.throws(() => reviewJobConflict(backward[0], backward[1], job({ status: 'in-progress' }), claims, 'uid'), /back to En route/);
});

test('unsupported or unconfirmed conflicts never rebase', () => {
  const rows = queue({ forbiddenField: 'value' });
  assert.throws(() => reviewJobConflict(rows[0], rows[1], job(), claims, 'uid'), /unsupported/);
  delete rows[0].submittedAt;
  assert.throws(() => reviewJobConflict(rows[0], rows[1], job(), claims, 'uid'), /confirmed version-conflict/);
  const duplicateCompletion = queue({ status: 'completed' });
  assert.throws(() => reviewJobConflict(duplicateCompletion[0], duplicateCompletion[1], job(), claims, 'uid'), /earlier completion/);
});

test('reviewed recovery leaves accepted photos and finalized report evidence untouched', () => {
  const rows = [
    { id: 'photo-one', kind: 'photo', jobId: JOB, state: 'synced', uploadedAt: 10 },
    { id: 'photo-two', kind: 'photo', jobId: JOB, state: 'synced', uploadedAt: 11 },
    { id: 'final-report', kind: 'service-form', jobId: JOB, state: 'synced', record: { status: 'completed', responseVersion: 1 } },
    ...queue({ notes: 'Saved technician work' }),
  ];
  const evidence = structuredClone(rows.slice(0, 3));
  const review = reviewJobConflict(rows[3], rows[4], job({ workNotes: 'Saved technician work' }), claims, 'uid');
  applyReviewedJobConflict(rows, review, 'satisfied', null);
  assert.deepEqual(rows.slice(0, 3), evidence);
  assert.equal(rows.filter(row => row.kind === 'photo').length, 2);
  assert.equal(rows.filter(row => row.kind === 'service-form').length, 1);
});

test('Firestore timestamp revisions normalize before review and resubmission', () => {
  const rows = queue({ status: 'in-progress' });
  const review = reviewJobConflict(rows[0], rows[1], job({ updatedAt: { seconds: 1700000000, nanoseconds: 0 } }), claims, 'uid');
  assert.equal(review.serverVersion, '2023-11-14T22:13:20.000Z');
  assert.equal(review.allSatisfied, false);
});
