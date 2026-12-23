const EDITABLE_FIELDS = new Set(['status', 'notes', 'actualWorkDone', 'actualHours', 'completionNotes', 'completedAt', 'estimateOutcome', 'departureExceptionReason']);
const LABELS = { status: 'Work status', notes: 'Technician work notes', actualWorkDone: 'Work completed', actualHours: 'Actual labor hours', completionNotes: 'Completion notes', completedAt: 'Completion time', estimateOutcome: 'Estimate outcome', departureExceptionReason: 'Departure exception' };
const revision = value => value?.toDate ? value.toDate().toISOString()
  : value?.seconds != null ? new Date(value.seconds * 1000 + (value.nanoseconds || 0) / 1e6).toISOString()
    : value?._seconds != null ? new Date(value._seconds * 1000 + (value._nanoseconds || 0) / 1e6).toISOString() : value || null;
const currentValue = (job, field) => field === 'notes' ? job.workNotes ?? job.notes ?? null : job[field] ?? null;
const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

function reviewJobConflict(row, completion, job, claims, uid) {
  if (!row || row.kind !== 'job' || row.state !== 'conflict' || !row.serverVersion || !row.submittedAt)
    throw new Error('This saved change has no confirmed version-conflict response. Keep it for management review.');
  if (!completion || completion.kind !== 'job' || completion.patch?.status !== 'completed' || completion.state !== 'pending'
    || completion.versionDependency !== row.id || completion.jobId !== row.jobId)
    throw new Error('The saved completion dependency changed. Refresh before resolving this operation.');
  if (completion.submittedAt || completion.attempts) throw new Error('The completion may already have reached the server. Ask management to verify its operation before changing the dependency.');
  if (!job || job.id !== row.jobId || job.companyId !== claims?.companyId)
    throw new Error('This job is no longer available in the current company. Saved work is retained.');
  if (claims.role === 'technician' && (job.assignedTo !== claims.membershipId || job.assignedToUid && job.assignedToUid !== uid))
    throw new Error('This job is no longer assigned to you. Ask management to reconcile the saved work.');
  if (!['scheduled', 'en-route', 'in-progress'].includes(job.status))
    throw new Error(`This job is now ${job.status || 'unavailable'}. Ask management to review the saved work before completion.`);
  const patch = row.patch || {}, keys = Object.keys(patch);
  if (!keys.length || keys.some(key => !EDITABLE_FIELDS.has(key))) throw new Error('This saved change contains unsupported fields. Ask management to review it.');
  if (patch.status === 'completed') throw new Error('An earlier completion also needs review. Ask management to verify which completion reached the server before resubmitting either one.');
  if (patch.status === 'en-route' && job.status === 'in-progress')
    throw new Error('The server already records work in progress. Do not move this job back to En route; ask management to review the saved change.');
  const fields = keys.map(key => ({ key, label: LABELS[key], saved: patch[key], current: currentValue(job, key), matches: same(patch[key], currentValue(job, key)) }));
  return { operationId: row.id, completionId: completion.id, expectedVersion: row.expectedVersion || null,
    serverVersion: revision(job.updatedAt), previousConflictVersion: row.serverVersion,
    fields, allSatisfied: fields.every(field => field.matches),
    serverChangedAgain: !same(revision(job.updatedAt), row.serverVersion) };
}

function applyReviewedJobConflict(rows, review, action, replacementId, now = Date.now()) {
  const row = rows.find(entry => entry.id === review.operationId);
  const completion = rows.find(entry => entry.id === review.completionId);
  if (!row || row.kind !== 'job' || row.state !== 'conflict' || !completion || completion.state !== 'pending'
    || completion.versionDependency !== row.id || completion.jobId !== row.jobId) throw new Error('Saved work changed. Refresh the conflict review.');
  if (action === 'satisfied') {
    if (!review.allSatisfied) throw new Error('The saved change is not fully reflected on the server.');
    row.state = 'synced'; row.serverVersion = review.serverVersion; row.reconciledAt = now;
    row.reconciliation = 'already-satisfied-after-explicit-review'; row.error = ''; row.errorCode = null;
    for (const next of rows) if (next.versionDependency === row.id && next.state === 'pending' && !next.submittedAt) {
      next.expectedVersion = review.serverVersion; next.nextAttempt = 0;
    }
    return { operationId: row.id, completionId: completion.id, reconciled: true };
  }
  if (action !== 'resubmit' || review.allSatisfied || !replacementId || rows.some(entry => entry.id === replacementId))
    throw new Error('Choose an available recovery action after reviewing the saved and server values.');
  const replacement = { ...row, id: replacementId, originalOperationId: row.originalOperationId || row.id,
    expectedVersion: review.serverVersion, baseVersion: review.serverVersion, state: 'pending', attempts: 0,
    nextAttempt: 0, createdAt: now, error: '', errorCode: null };
  delete replacement.submittedAt; delete replacement.server; delete replacement.serverVersion;
  row.state = 'discarded'; row.supersededBy = replacementId; row.supersededReason = 'explicit-reviewed-conflict-resubmission';
  for (const next of rows) if (next.versionDependency === row.id && !next.submittedAt) {
    next.versionDependency = replacementId;
    if (next.state === 'pending') next.nextAttempt = 0;
  }
  rows.splice(rows.indexOf(row) + 1, 0, replacement);
  return { operationId: replacementId, completionId: completion.id, reconciled: false };
}
module.exports = { reviewJobConflict, applyReviewedJobConflict };
