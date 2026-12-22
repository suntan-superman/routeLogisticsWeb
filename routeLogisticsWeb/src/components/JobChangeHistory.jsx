import { PencilSquareIcon } from '@heroicons/react/24/outline';

const labels = { customerId: 'Customer changed', customerName: 'Customer updated', appointmentKind: 'Appointment type changed', estimateOutcome: 'Estimate outcome changed', inquiryId: 'Inquiry link changed', servicePropertyId: 'Service property changed', serviceType: 'Service changed', serviceTemplateSelection: 'Service checklist changed', date: 'Appointment date changed', time: 'Appointment time changed', estimatedDuration: 'Duration changed', assignedTo: 'Technician reassigned', assignedToDisplay: 'Technician reassigned', assignmentNeedsAttention: 'Assignment attention', assignmentReview: 'Assignment review', rescheduleRequired: 'Rescheduling attention', address: 'Address changed', serviceProperty: 'Service property changed', serviceCategory: 'Service category changed', serviceAreaExceptionId: 'Coverage approval changed', totalCost: 'Customer price changed', priority: 'Priority changed', notes: 'Job instructions changed' };
const readable = (field, value, technicianName) => {
  if (value == null || value === '') return 'None';
  if (field === 'assignedTo') return technicianName(value);
  if (field === 'assignedToDisplay') return String(value);
  if (field === 'totalCost') return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(Number(value) || 0);
  if (field === 'estimatedDuration') return `${value} hours`;
  if (field === 'serviceProperty') return typeof value === 'object' ? value.address || 'Property record' : String(value);
  if (field === 'serviceTemplateSelection') {
    const item = typeof value === 'string' ? (() => { try { return JSON.parse(value); } catch { return null; } })() : value;
    return item?.name ? `${item.name}${item.version ? ` v${item.version}` : ''}` : item?.version ? `Checklist template v${item.version}` : 'Checklist template';
  }
  if (['assignmentNeedsAttention', 'rescheduleRequired'].includes(field)) return value === true ? 'Required' : value === false ? 'Cleared' : 'Unknown';
  if (field === 'date' && /^\d{4}-\d{2}-\d{2}$/.test(String(value))) return new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(`${value}T12:00:00Z`));
  if (typeof value === 'object') return 'Updated';
  return String(value);
};

export const ModifiedBadge = ({ job }) => job?.isModified ? <span className="ml-2 inline-flex items-center rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800" title="Changed from the original scheduled details">Modified</span> : null;

export default function JobChangeHistory({ job, timeZone = 'America/Los_Angeles', technicianName = () => 'Technician record unavailable' }) {
  if (!job?.isModified || !job.revisions?.length) return null;
  return <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-amber-950"><div className="mb-3 flex items-center gap-2 text-sm font-semibold"><PencilSquareIcon className="h-4 w-4" />Job changes ({job.revisions.length})</div><ul className="space-y-3">{[...job.revisions].reverse().map((revision, index) => {
    const original = revision.changes || [];
    const changes = original.filter(change => !['assignedTo', 'assignedToUid', 'assignedToName'].includes(change.field));
    const assignment = original.find(change => change.field === 'assignedTo') || original.find(change => change.field === 'assignedToUid');
    const historicalName = original.find(change => change.field === 'assignedToName');
    if (assignment || historicalName) changes.unshift({ field: 'assignedToDisplay', from: historicalName?.from || (assignment?.from ? technicianName(assignment.from) : 'Unassigned'), to: historicalName?.to || (assignment?.to ? technicianName(assignment.to) : 'Unassigned') });
    const date = new Date(revision.at);
    const when = Number.isFinite(date.getTime()) ? new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeStyle: 'short', timeZone }).format(date) : 'Date unavailable';
    return <li key={`${revision.at || 'unknown'}-${index}`} className="rounded border border-amber-200 bg-white p-3 text-sm"><p className="font-semibold">{changes.length === 1 ? labels[changes[0].field] || 'Job updated' : changes.some(change => change.field === 'assignedToDisplay') ? 'Appointment and technician updated' : 'Job updated'}</p><p className="text-xs text-gray-700">{when} · {revision.by || 'User unavailable'}</p>{revision.reason && <p className="mt-1">Reason: {revision.reason}</p>}<ul className="mt-2 space-y-1">{changes.map(change => { const before = readable(change.field, change.from, technicianName), after = readable(change.field, change.to, technicianName); return <li key={change.field}><span className="font-medium">{labels[change.field] || change.label || 'Detail changed'}:</span> {change.field === 'serviceTemplateSelection' && before === after ? 'Checklist assignment updated; earlier template details unavailable' : `${before} → ${after}`}</li>; })}</ul></li>;
  })}</ul></div>;
}
