const tones = {
  scheduled: 'border-blue-300 bg-blue-50 text-blue-900',
  'en-route': 'border-cyan-300 bg-cyan-50 text-cyan-900',
  'in-progress': 'border-amber-300 bg-amber-50 text-amber-900',
  completed: 'border-green-300 bg-green-50 text-green-900',
  cancelled: 'border-gray-300 bg-gray-50 text-gray-800',
  canceled: 'border-gray-300 bg-gray-50 text-gray-800',
};

export default function JobStatusBadge({ status, overdue = false }) {
  const label = overdue && !['completed', 'cancelled', 'canceled'].includes(status) ? 'Overdue' : status ? status.replace(/-/g, ' ') : 'Status unknown';
  const tone = overdue && label === 'Overdue' ? 'border-red-300 bg-red-50 text-red-900' : tones[status] || 'border-gray-300 bg-gray-50 text-gray-800';
  return <span aria-label={`Status: ${label}`} className={`inline-flex items-center rounded-full border px-2.5 py-1 text-xs font-semibold capitalize ${tone}`}>{label}</span>;
}
