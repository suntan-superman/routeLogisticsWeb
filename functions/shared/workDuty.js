const { HttpsError } = require('firebase-functions/v2/https');
const { hash } = require('../security');

const millis = value => value?.toMillis ? value.toMillis() : value instanceof Date ? value.getTime() : typeof value === 'string' ? Date.parse(value) : NaN;

// Only assigned technician work requires a shift. Management scheduling and
// read-only job access remain available while staff are off duty.
async function requireTechnicianOnDuty(db, actor, reader = db, at = Date.now()) {
  if (actor.role !== 'technician') return;
  const companyId = actor.companyId || actor.company?.id;
  const uid = actor.uid;
  const memberId = actor.memberId || uid;
  if (!companyId || !uid || !memberId) throw new HttpsError('permission-denied', 'Your company work shift could not be verified.');
  const ref = db.doc(`rlWorkShifts/${hash(`${companyId}:${uid}`)}`);
  const shift = await (reader === db ? ref.get() : reader.get(ref));
  if (!shift.exists || shift.get('companyId') !== companyId || shift.get('userId') !== uid || shift.get('memberId') !== memberId
    || shift.get('status') !== 'on-duty' || shift.get('trackingConsent') !== true || !(millis(shift.get('expiresAt')) > at)) {
    throw new HttpsError('failed-precondition', 'Start your work shift before changing this job. You can still view its details or request reassignment.', { reason: 'shift-required' });
  }
}

module.exports = { requireTechnicianOnDuty };
