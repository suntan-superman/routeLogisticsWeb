const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

export function compareGridRows(left, right, key, direction, valueFor) {
  const a = valueFor(left, key), b = valueFor(right, key);
  const missingA = a === '' || a === null || a === undefined || Number.isNaN(a);
  const missingB = b === '' || b === null || b === undefined || Number.isNaN(b);
  if (missingA || missingB) {
    const missingOrder = Number(missingA) - Number(missingB);
    if (missingOrder) return missingOrder;
  }
  const order = typeof a === 'number' && typeof b === 'number' ? a - b : collator.compare(String(a ?? ''), String(b ?? ''));
  return (direction === 'desc' ? -order : order) || collator.compare(String(left.id || ''), String(right.id || ''));
}

export const defaultGridDirection = key => ['createdAt', 'created', 'issueDate', 'total'].includes(key) ? 'desc' : 'asc';
