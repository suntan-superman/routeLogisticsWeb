const { HttpsError } = require('firebase-functions/v2/https');
const { hash, documentId, requireAuth, requireStaff, rateLimit } = require('./security');
const { hasCapability } = require('./access');
const { servicePropertySite } = require('./serviceAreaWorkflows');
const { availabilityRef, availabilityView } = require('./staffAvailability');
const { projectJob } = require('./workData');
const { alertsForJob } = require('./shared/operationalAlerts');
function routeDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(Date.parse(value)) || new Date(value).toISOString().slice(0, 10) !== value) throw new HttpsError('invalid-argument', 'Choose a valid service date.');
  return value;
}
function coordinates(data) {
  if (data?.latitude == null || data?.longitude == null || data.latitude === '' || data.longitude === '') return null;
  const lat = Number(data.latitude), lng = Number(data.longitude);
  return Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? { lat, lng } : null;
}
async function routingScope(db, request) {
  const { token } = requireAuth(request, true);
  const staff = await requireStaff(db, request, token.companyId);
  const memberId = documentId(request.data?.memberId, 'technician');
  if (staff.role === 'technician' && memberId !== staff.memberId) throw new HttpsError('permission-denied', 'You can view only your own daily route.');
  let memberUid = memberId;
  const memberAliases = new Set([memberId]);
  if (memberId !== staff.company.get('ownerId')) {
    const member = await db.doc(`teamMembers/${memberId}`).get();
    if (member.get('companyId') !== token.companyId || member.get('status') !== 'active' || !member.get('uid')) throw new HttpsError('failed-precondition', 'Select an active team member.');
    memberUid = member.get('uid');
    if (staff.role !== 'technician') memberAliases.add(memberUid);
  } else {
    const aliases = await db.collection('teamMembers').where('companyId', '==', token.companyId).where('uid', '==', memberId).limit(21).get();
    if (aliases.size > 20) throw new HttpsError('failed-precondition', 'The owner staff identities need review before loading a route.');
    aliases.docs.forEach(row => memberAliases.add(row.id));
  }
  if ((await db.doc(`rlAccountDeletions/${documentId(memberUid)}`).get()).exists) throw new HttpsError('failed-precondition', 'This staff account is no longer available.');
  return { ...staff, companyId: token.companyId, memberId, memberUid, memberAliases: [...memberAliases], date: routeDate(request.data?.date) };
}
function routeHandlers(db) {
  return {
    team: async (request) => {
      const { token } = requireAuth(request, true), staff = await requireStaff(db, request, token.companyId);
      const members = await db.collection('teamMembers').where('companyId', '==', token.companyId).where('status', '==', 'active').get();
      const candidates = members.docs.filter((d) => d.get('uid') && (staff.role !== 'technician' || d.id === staff.memberId) && d.get('uid') !== staff.company.get('ownerId')).map((d) => ({ id: d.id, uid: d.get('uid'), member: d.data(), role: d.get('role') }));
      if (staff.role !== 'technician') candidates.unshift({ id: staff.company.get('ownerId'), uid: staff.company.get('ownerId'), name: 'Company owner', role: 'owner' });
      const profiles = candidates.length ? await db.getAll(...candidates.map(person => db.doc(`users/${documentId(person.uid)}`))) : [];
      const team = [];
      for (const [index, person] of candidates.entries()) {
        const [deleted, availability] = await Promise.all([db.doc(`rlAccountDeletions/${documentId(person.uid)}`).get(), availabilityRef(db, token.companyId, person.uid).get()]);
        if (!deleted.exists) {
          const view = availabilityView(availability.data());
          const profile = profiles[index]?.data() || {};
          const safeProfile = !profile.rlCompanyId && !profile.companyId || [profile.rlCompanyId, profile.companyId].includes(token.companyId) ? profile : {};
          const full = data => [data.firstName, data.lastName].filter(value => typeof value === 'string' && value.trim()).join(' ').trim();
          const named = data => [data.name, data.displayName, data.fullName, full(data)].find(value => typeof value === 'string' && value.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim()))?.trim();
          const name = person.name || named(person.member || {}) || named(safeProfile) || person.member?.email || safeProfile.email || 'Technician';
          team.push({ id: person.id, name, role: person.role, fieldWorkEnabled: view.fieldWorkEnabled, availability: view });
        }
      }
      const data = staff.company.data();
      return { team, companyId: token.companyId, startAddress: [data.address, data.city, data.state, data.zipCode].filter((v) => typeof v === 'string' && v.trim()).join(', ') };
    },
    get: async (request) => {
      const scope = await routingScope(db, request);
      await rateLimit(db, 'route-read', request.auth.uid, 30);
      const snap = await db.collection('jobs').where('companyId', '==', scope.companyId).where('assignedTo', 'in', scope.memberAliases).where('date', '==', scope.date).limit(101).get();
      const jobs = snap.docs.slice(0, 100).filter(job => {
        const data = job.data();
        return !['completed', 'cancelled'].includes(data.status) && (!data.assignedToUid || data.assignedToUid === scope.memberUid);
      });
      const customerIds = [...new Set(jobs.map(job => job.get('customerId')).filter(Boolean).map(id => documentId(id)))];
      const customerRows = customerIds.length ? await db.getAll(...customerIds.map(id => db.doc(`customers/${id}`))) : [];
      const customers = new Map(customerRows.filter(row => row.exists && row.get('companyId') === scope.companyId).map(row => [row.id, row.data()]));
      const stops = [];
      for (const job of jobs) {
        const data = job.data(), customerData = customers.get(data.customerId) || {};
        const property = servicePropertySite(data);
        const address = property ? property.address : typeof data.address === 'string' && data.address.trim() ? data.address : [customerData.address, customerData.city, customerData.state, customerData.zipCode].filter((v) => typeof v === 'string' && v.trim()).join(', ');
        const hours = Number(data.estimatedDuration ?? data.duration ?? 0);
        const customerName = data.customerName || customerData.name || [customerData.firstName, customerData.lastName].filter(Boolean).join(' ') || 'Customer';
        const projected = projectJob(job.id, { ...data, customerName, customerPhone: data.customerPhone || customerData.phone || customerData.phoneNumber || '', address, operationalAlerts: alertsForJob({ id: job.id, ...data }, customerData) }, scope.role);
        stops.push({ ...projected, customerName, serviceType: data.serviceType || 'Service', time: data.time || '', windowStart: data.windowStart || data.time || '', windowEnd: data.windowEnd || '', durationMinutes: Number.isFinite(hours) ? Math.max(0, hours * 60) : 0, location: property ? coordinates(property) : coordinates(data) || coordinates(customerData), address });
      }
      stops.sort((a, b) => a.time.localeCompare(b.time) || a.id.localeCompare(b.id));
      const saved = await db.doc(`rlRoutes/${hash(`${scope.companyId}:${scope.memberId}:${scope.date}`)}`).get();
      return { stops, saved: saved.exists ? saved.data() : null, truncated: snap.size > 100 };
    },
    save: async (request) => {
      const scope = await routingScope(db, request);
      if (!hasCapability(scope.role, 'routes.optimize')) throw new HttpsError('permission-denied', 'Dispatch permission is required to change route order.');
      await rateLimit(db, 'route-save', request.auth.uid, 20);
      const ids = request.data?.jobIds;
      if (!Array.isArray(ids) || !ids.length || ids.length > 25 || new Set(ids).size !== ids.length) throw new HttpsError('invalid-argument', 'Select between 1 and 25 distinct jobs.');
      const refs = ids.map((id) => db.doc(`jobs/${documentId(id)}`));
      const ref = db.doc(`rlRoutes/${hash(`${scope.companyId}:${scope.memberId}:${scope.date}`)}`);
      return db.runTransaction(async (tx) => {
        const [previous, ...jobs] = await Promise.all([tx.get(ref), ...refs.map((job) => tx.get(job))]);
        if ((previous.get('revision') || 0) !== (request.data.revision || 0)) throw new HttpsError('aborted', 'The saved route changed. Reload before saving.');
        if (jobs.some((job) => !job.exists || job.get('companyId') !== scope.companyId || !scope.memberAliases.includes(job.get('assignedTo')) || job.get('assignedToUid') && job.get('assignedToUid') !== scope.memberUid || job.get('date') !== scope.date || ['completed', 'cancelled'].includes(job.get('status')))) throw new HttpsError('permission-denied', 'A job is no longer eligible for this technician and date. Reload the route.');
        const revision = (previous.get('revision') || 0) + 1;
        tx.set(ref, { companyId: scope.companyId, memberId: scope.memberId, date: scope.date, jobIds: ids, startAddress: String(request.data.startAddress || '').slice(0, 500), returnToStart: request.data.returnToStart === true, updatedBy: request.auth.uid, updatedAt: new Date().toISOString(), revision });
        return { revision };
      });
    },
  };
}
module.exports = { routeHandlers, routingScope, routeDate, coordinates };
