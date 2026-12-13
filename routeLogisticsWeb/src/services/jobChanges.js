// Scope fields tracked for "changed from original" auditing on jobs.
export const TRACKED_FIELDS = [
  ['customerId', 'Customer record'],
  ['customerName', 'Customer'],
  ['appointmentKind', 'Appointment kind'],
  ['estimateOutcome', 'Estimate outcome'],
  ['inquiryId', 'Inquiry'],
  ['servicePropertyId', 'Saved service property'],
  ['serviceType', 'Service type'],
  ['serviceTemplateSelection', 'Service checklist template'],
  ['date', 'Date'],
  ['time', 'Start time'],
  ['estimatedDuration', 'Duration (hrs)'],
  ['assignedTo', 'Technician'],
  ['address', 'Address'],
  ['serviceProperty', 'Service property'],
  ['serviceCategory', 'Service category'],
  ['serviceAreaExceptionId', 'Out-of-area approval'],
  ['totalCost', 'Price'],
  ['priority', 'Priority'],
  ['notes', 'Notes']
];

const norm = (v) => (v === undefined || v === null ? '' : String(v).trim());
const geographyFields = new Set(['serviceProperty', 'serviceCategory', 'serviceAreaExceptionId']);
const propertyAddress = value => norm(typeof value === 'object' && value ? value.address || value.formattedAddress : value);

export const snapshotJob = (job) =>
  Object.fromEntries(TRACKED_FIELDS.map(([key]) => [key, (key === 'estimatedDuration' ? job.estimatedDuration ?? job.duration : job[key]) ?? '']));

export function diffJob(before, after) {
  return TRACKED_FIELDS.reduce((acc, [key, label]) => {
    // An ordinary legacy edit does not remove or recertify a stored geography
    // snapshot simply because those optional fields were omitted by the form.
    if ((geographyFields.has(key) || key === 'appointmentKind' || key === 'serviceTemplateSelection') && !Object.hasOwn(after, key)) return acc;
    const beforeValue = key === 'estimatedDuration' ? before.estimatedDuration ?? before.duration : before[key];
    const afterValue = key === 'estimatedDuration' ? after.estimatedDuration ?? after.duration : after[key];
    const from = key === 'serviceTemplateSelection' ? JSON.stringify(beforeValue || null) : key === 'serviceProperty' ? propertyAddress(beforeValue) : key === 'totalCost' || key === 'estimatedDuration' ? Number(beforeValue || 0) : norm(beforeValue);
    const to = key === 'serviceTemplateSelection' ? JSON.stringify(afterValue || null) : key === 'serviceProperty' ? propertyAddress(afterValue) : key === 'totalCost' || key === 'estimatedDuration' ? Number(afterValue || 0) : norm(afterValue);
    if (from !== to) acc.push({ field: key, label, from: beforeValue ?? '', to: afterValue ?? '' });
    return acc;
  }, []);
}

// Returns the Firestore updates for an edit, or null when nothing changed.
export function buildJobEdit(job, next, { by, reason, now = new Date().toISOString() }) {
  const changes = diffJob(job, next);
  if (!changes.length) return null;
  const revision = { at: now, by: by || 'Unknown', reason: norm(reason), changes };
  return {
    ...next,
    isModified: true,
    originalDetails: job.originalDetails || snapshotJob(job),
    lastModifiedAt: now,
    revisions: [...(job.revisions || []), revision].slice(-50)
  };
}
