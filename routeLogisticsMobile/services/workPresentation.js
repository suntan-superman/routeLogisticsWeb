function timeMinutes(value) {
  const match = String(value || '').match(/^(\d{1,2}):(\d{2})\s*(AM|PM)?$/i);
  if (!match) return 24 * 60;
  let hour = Number(match[1]), minute = Number(match[2]);
  if (match[3]) hour = hour % 12 + (match[3].toUpperCase() === 'PM' ? 12 : 0);
  return hour < 24 && minute < 60 ? hour * 60 + minute : 24 * 60;
}
function sortJobs(jobs = []) {
  return [...jobs].sort((a,b) => String(a.date || '').localeCompare(String(b.date || ''))
    || timeMinutes(a.time) - timeMinutes(b.time) || String(a.id).localeCompare(String(b.id)));
}
function nextJob(jobs = []) {
  const sorted = sortJobs(jobs);
  return sorted.find(job => job.status === 'in-progress') || sorted.find(job => job.status === 'en-route')
    || sorted.find(job => job.status === 'scheduled') || null;
}
function groupJobs(jobs = []) {
  const groups = new Map();
  for (const job of sortJobs(jobs)) {
    const date = job.date || 'Date not set';
    if (!groups.has(date)) groups.set(date, []);
    groups.get(date).push(job);
  }
  return [...groups].map(([date, jobs]) => ({ date, jobs }));
}
function dayLabel(day) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day || '')) return day || 'Date not set';
  const [year, month, date] = day.split('-').map(Number);
  return new Date(year, month - 1, date, 12).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
}
function formatDuration(hours) {
  if (hours === null || hours === undefined || hours === '') return 'Duration not set';
  const minutes = Math.round(Number(hours) * 60);
  if (!Number.isFinite(minutes) || minutes < 0) return 'Duration not set';
  const whole = Math.floor(minutes / 60), rest = minutes % 60;
  return [whole ? `${whole} hour${whole === 1 ? '' : 's'}` : '', rest || !whole ? `${rest} minute${rest === 1 ? '' : 's'}` : ''].filter(Boolean).join(' ');
}
function formatAppointment(job, timeZone = 'America/Los_Angeles', locale) {
  const rawDate = String(job?.date || ''), match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(rawDate);
  if (!match) return [rawDate, job?.time || 'Time not set'].filter(Boolean).join(' · ');
  const [, year, month, day] = match.map(Number);
  const noon = new Date(Date.UTC(year, month - 1, day, 12));
  if (noon.getUTCFullYear() !== year || noon.getUTCMonth() + 1 !== month || noon.getUTCDate() !== day) return [rawDate, job?.time || 'Time not set'].join(' · ');
  const dateLabel = new Intl.DateTimeFormat(locale, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' }).format(noon);
  const minutes = timeMinutes(job?.time);
  if (minutes === 24 * 60) return `${dateLabel} · ${job?.time || 'Time not set'}`;
  const wallTime = new Date(Date.UTC(year, month - 1, day, Math.floor(minutes / 60), minutes % 60));
  const timeLabel = new Intl.DateTimeFormat(locale, { hour: 'numeric', minute: '2-digit', timeZone: 'UTC' }).format(wallTime);
  let zone = '';
  try { zone = new Intl.DateTimeFormat(locale, { timeZone, timeZoneName: 'short' }).formatToParts(noon).find(part => part.type === 'timeZoneName')?.value || ''; } catch { /* A malformed legacy zone cannot hide the appointment. */ }
  return `${dateLabel} · ${timeLabel}${zone ? ` ${zone}` : ''}`;
}
function normalizeJobLocation(job, customer) {
  if (!job) return job;
  const text = value => typeof value === 'string' ? value.trim() : '';
  const property = job.serviceProperty && typeof job.serviceProperty === 'object' ? job.serviceProperty : null;
  const propertyAddress = text(property?.address), selectedProperty = !!job.servicePropertyId || !!propertyAddress;
  const ownAddress = job.address && typeof job.address === 'object' ? job.address : null;
  const customerAddress = customer?.address && typeof customer.address === 'object' ? customer.address : null;
  const ownStreet = propertyAddress || text(job.address) || text(ownAddress?.street) || text(ownAddress?.line1);
  const customerStreet = text(customer?.address) || text(customerAddress?.street) || text(customerAddress?.line1);
  const useCustomerLocation = !ownStreet && !selectedProperty;
  // Customer detail is already authorized by the workspace endpoint. Copy only
  // contact and service-location fields; never merge a customer document into a job.
  const normalized = { ...job, address: ownStreet || (selectedProperty ? '' : customerStreet),
    customerName: text(job.customerName) || text(customer?.name) || [text(customer?.firstName), text(customer?.lastName)].filter(Boolean).join(' '),
    customerPhone: text(job.customerPhone) || text(customer?.phone) || text(customer?.phoneNumber),
    serviceInstructions: text(job.serviceInstructions) || (!selectedProperty ? text(customer?.serviceInstructions) : ''),
    ...(text(job.propertyAccessInstructions) || text(property?.accessInstructions) ? { propertyAccessInstructions: text(job.propertyAccessInstructions) || text(property?.accessInstructions) } : {}),
  };
  for (const field of ['city', 'state', 'zipCode']) normalized[field] = (propertyAddress ? text(property[field]) : text(job[field]) || text(ownAddress?.[field]))
    || (useCustomerLocation ? text(customer?.[field]) || text(customerAddress?.[field]) : '');
  if (useCustomerLocation) {
    const lat = customer?.latitude ?? customer?.location?.latitude ?? customer?.location?.lat;
    const lng = customer?.longitude ?? customer?.location?.longitude ?? customer?.location?.lng;
    if (typeof lat === 'number' && typeof lng === 'number' && Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180
      && job.latitude == null && job.longitude == null && !job.location) Object.assign(normalized, { latitude: lat, longitude: lng });
  }
  if (propertyAddress) {
    const lat = property.latitude ?? property.location?.lat, lng = property.longitude ?? property.location?.lng;
    if (typeof lat === 'number' && typeof lng === 'number' && Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180) Object.assign(normalized, { latitude: lat, longitude: lng });
    else { delete normalized.latitude; delete normalized.longitude; delete normalized.location; }
  }
  return normalized;
}
function jobDestination(job) {
  const property = job?.serviceProperty, selected = typeof property?.address === 'string' && !!property.address.trim();
  const lat = selected ? property.latitude ?? property.location?.lat : job?.latitude ?? job?.location?.lat, lng = selected ? property.longitude ?? property.location?.lng : job?.longitude ?? job?.location?.lng;
  if (typeof lat === 'number' && typeof lng === 'number' && Number.isFinite(lat) && Number.isFinite(lng)
    && Math.abs(lat) <= 90 && Math.abs(lng) <= 180) return `${lat},${lng}`;
  return selected ? property.address.trim() : [job?.address, job?.city, job?.state, job?.zipCode].filter(value => typeof value === 'string' && value.trim()).join(', ');
}
const navigationUrl = job => `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(jobDestination(job))}&travelmode=driving`;
module.exports = { timeMinutes, sortJobs, nextJob, groupJobs, dayLabel, formatAppointment, formatDuration, normalizeJobLocation, jobDestination, navigationUrl };
