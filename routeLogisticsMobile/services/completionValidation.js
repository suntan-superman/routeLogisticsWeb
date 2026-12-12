const { isEstimateVisit, ESTIMATE_OUTCOMES } = require('./estimateVisitPolicy');

function completionProblem(draft, job) {
  const work = String(draft?.actualWorkDone || '').trim();
  const notes = String(draft?.completionNotes || '').trim();
  const hours = String(draft?.actualHours ?? '').trim();
  const departure = String(draft?.departureExceptionReason || '').trim();
  if (!work) return { field: 'actualWorkDone', message: 'Describe the work completed before submitting. This field is required.' };
  if (work.length > 10000) return { field: 'actualWorkDone', message: 'Work completed must be at most 10,000 characters.' };
  if (notes.length > 10000) return { field: 'completionNotes', message: 'Completion notes must be at most 10,000 characters.' };
  if (hours && (!Number.isFinite(Number(hours)) || Number(hours) < 0 || Number(hours) > 744)) return { field: 'actualHours', message: 'Enter actual work hours between 0 and 744 (zero is allowed), or leave this optional field empty.' };
  if (draft?.estimateOutcome && (!isEstimateVisit(job) || !Object.hasOwn(ESTIMATE_OUTCOMES, draft.estimateOutcome))) return { field: 'estimateOutcome', message: 'Choose a valid outcome for this estimate visit.' };
  if (departure && (departure.length < 5 || departure.length > 1000)) return { field: 'departureExceptionReason', message: 'Enter a departure exception reason between 5 and 1,000 characters.' };
  return null;
}

module.exports = { completionProblem };
