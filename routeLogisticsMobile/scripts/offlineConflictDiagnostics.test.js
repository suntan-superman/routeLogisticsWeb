const { test } = require('node:test');
const assert = require('node:assert/strict');
const { conflictOperationSummary } = require('../services/offlineConflictDiagnostics');

test('conflicting job operation exposes only safe metadata and field match results', () => {
  const summary = conflictOperationSummary({
    id: 'earlier-job', kind: 'job', state: 'conflict', expectedVersion: 'v1', serverVersion: 'v2',
    submittedAt: 123, attempts: 1, patch: { status: 'in-progress', notes: 'private technician note' },
    server: { status: 'scheduled', notes: 'another private note' },
  });
  assert.deepEqual(summary.patchFields, ['notes', 'status']);
  assert.equal(summary.intendedStatus, 'in-progress');
  assert.deepEqual(summary.serverMatches, { notes: false, status: false });
  assert.equal(summary.submittedAt, 123);
  assert.doesNotMatch(JSON.stringify(summary), /private technician note|another private note/);
});

test('missing server comparison stays unknown and does not invent acceptance', () => {
  const summary = conflictOperationSummary({ id: 'earlier-job', kind: 'job', state: 'conflict', patch: { notes: 'unsent' } });
  assert.equal(summary.serverMatches, null);
  assert.equal(summary.intendedStatus, null);
  assert.equal(conflictOperationSummary({ kind: 'photo', patch: { notes: 'secret' } }), null);
});
