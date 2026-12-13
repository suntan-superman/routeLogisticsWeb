const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

export const defaultJobSortDirection = key => ['date', 'cost'].includes(key) ? 'desc' : 'asc';

function compareValues(left, right, direction, numeric = false) {
  const missingLeft = left === '' || left === null || left === undefined || Number.isNaN(left);
  const missingRight = right === '' || right === null || right === undefined || Number.isNaN(right);
  if (missingLeft || missingRight) return Number(missingLeft) - Number(missingRight);
  const result = numeric ? Number(left) - Number(right) : collator.compare(String(left), String(right));
  return direction === 'desc' ? -result : result;
}

export function compareJobs(left, right, key = 'date', direction = 'desc', assignedName = job => job.assignedToName) {
  let result = 0;
  switch (key) {
    case 'service': result = compareValues(left.serviceType, right.serviceType, direction); break;
    case 'customer': result = compareValues(left.customerName, right.customerName, direction); break;
    case 'date':
      result = compareValues(left.date, right.date, direction);
      if (!result) result = compareValues(left.time, right.time, direction);
      break;
    case 'status': result = compareValues(left.status, right.status, direction); break;
    case 'assigned': result = compareValues(left.assignedTo ? assignedName(left) : '', right.assignedTo ? assignedName(right) : '', direction); break;
    case 'cost': result = compareValues(left.totalCost, right.totalCost, direction, true); break;
    default: break;
  }
  return result || collator.compare(String(left.id || ''), String(right.id || ''));
}
