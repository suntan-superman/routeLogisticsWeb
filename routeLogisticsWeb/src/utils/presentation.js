export function formatDuration(hours) {
  if (hours === null || hours === undefined || hours === '') return 'Not specified';
  const minutes = Math.round(Number(hours) * 60);
  if (!Number.isFinite(minutes) || minutes < 0) return 'Not specified';
  const wholeHours = Math.floor(minutes / 60);
  const remainder = minutes % 60;
  if (!wholeHours) return `${remainder} minute${remainder === 1 ? '' : 's'}`;
  return `${wholeHours} hour${wholeHours === 1 ? '' : 's'}${remainder ? ` ${remainder} minute${remainder === 1 ? '' : 's'}` : ''}`;
}

export function formatCustomerPrice(value) {
  if (value === null || value === undefined || value === '' || !Number.isFinite(Number(value))) return 'Price unavailable';
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(Number(value));
}

export function formatServiceAddress(job) {
  const address = String(job?.address || '').trim().replace(/,\s*,/g, ',');
  const city = String(job?.city || '').trim(), state = String(job?.state || '').trim(), zip = String(job?.zipCode || '').trim();
  const includes = value => value && new RegExp(`\\b${value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(address);
  const locality = [!includes(city) && city, [!includes(state) && state, !includes(zip) && zip].filter(Boolean).join(' ')].filter(Boolean).join(', ');
  return [address, locality].filter(Boolean).join(', ') || 'Address unavailable';
}
