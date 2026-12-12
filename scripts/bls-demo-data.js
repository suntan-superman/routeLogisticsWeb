/*
 * Privileged, idempotent BLS demonstration seeder. Dry run is the default.
 * Usage: node scripts/bls-demo-data.js [--dry-run|--apply|--verify]
 * Never use this utility for a tenant other than the pinned demonstration company.
 */
const { createHash, randomBytes } = require('node:crypto');
const { createRequire } = require('node:module');
const path = require('node:path');
const req = createRequire(path.resolve(__dirname, '../functions/package.json'));
const { initializeApp, getApps, applicationDefault } = req('firebase-admin/app');
const { getFirestore } = req('firebase-admin/firestore');
const { getAuth } = req('firebase-admin/auth');
const { getStorage } = req('firebase-admin/storage');
const { invoiceHandlers } = require('../functions/invoices');
const { invoiceLedgerHandlers } = require('../functions/invoiceLedger');
const { estimateHandlers } = require('../functions/estimates');
const { jobPhotoHandler } = require('../functions/jobPhotos');
const { buildInitialPlan } = require('../functions/recurring');

const PROJECT = 'mi-factotum-field-service';
const COMPANY_ID = 'lpjGmKzvYsI2PhiL0HUZ';
const COMPANY_NAME = 'Bakersfield Lawncare Service';
const BATCH = 'bls-demo-v1';
const services = [
  ['Lawn maintenance', 'Lawn maintenance', 75],
  ['Irrigation inspection', 'Irrigation work', 95],
  ['Sprinkler repair', 'Irrigation work', 145],
  ['Hedge trimming', 'Plant & Soil Care', 125],
  ['Commercial landscaping', 'Basic landscaping upgrades', 195],
  ['Property cleanup', 'Seasonal cleanups', 165],
];
const firstNames = ['Avery','Jordan','Casey','Morgan','Riley','Taylor','Parker','Quinn','Rowan','Skyler','Emery','Harper','Sage','Dakota','Reese','Bailey','Finley','Charlie','Ellis','Jamie','Marley','Robin','Drew','Kai','Lane'];
const lastNames = ['Meadow','Brook','Cedar','Hollis','Wilder','Grove','Larkin','Vale','Reed','Stone','Marlow','West','Hart','Lane','Bell','Rowe','Sutton','Pine','River','Blair','Everett','Quill','Willow','Field','Fern'];
const publicSites = [
  ['The Park at River Walk',35.3529,-119.1006],['Yokuts Park',35.3750,-119.0878],
  ['Mill Creek Park',35.3749,-119.0019],['Kern County Museum',35.3921,-119.0184],
  ['Bakersfield Museum of Art',35.3730,-119.0082],['Beale Memorial Library',35.3742,-119.0169],
  ['Beach Park',35.3630,-119.0395],['Hart Memorial Park',35.4382,-118.9269],
  ['Central Park at Mill Creek',35.3736,-119.0026],['Mechanics Bank Arena',35.3699,-119.0111],
];
const id = (kind, number) => `bls_demo_${kind}_${String(number).padStart(3, '0')}`;
const hash = value => createHash('sha256').update(value).digest('hex');
const day = date => date.toISOString().slice(0, 10);
const addDays = (date, count) => new Date(date.getTime() + count * 86400000);
const mondayAfter = date => addDays(date, (8 - date.getUTCDay()) % 7 || 7);
const weekdaysBefore = (start, count) => {
  const days = [];
  for (let offset = 1; days.length < count; offset++) {
    const date = addDays(start, -offset);
    if (date.getUTCDay() > 0 && date.getUTCDay() < 6) days.push(date);
  }
  return days;
};
const siteFor = index => {
  const [site, latitude, longitude] = publicSites[index % publicSites.length];
  return { address: `Demonstration site ${String(index + 1).padStart(2, '0')} near ${site}, Bakersfield, CA`, latitude, longitude,
    validated: false, validationStatus: 'synthetic-demo', syntheticLocation: true, locationType: 'DEMONSTRATION' };
};
const customerFor = (number, ownerId, now) => {
  const propertyCount = number < 10 ? 2 + number % 2 : 1;
  const properties = Array.from({ length: propertyCount }, (_, p) => ({ ...siteFor(number * 3 + p), id: id(`property_${number}`, p + 1),
    label: p === 0 ? number % 5 === 0 ? 'office' : 'home' : 'other', revision: 1, updatedAt: now }));
  const name = `${firstNames[number % 25]} ${lastNames[Math.floor(number / 2) % 25]}`;
  return { companyId: COMPANY_ID, userId: ownerId, name, email: `bls-demo-customer-${String(number + 1).padStart(2, '0')}@example.invalid`,
    emailNormalized: `bls-demo-customer-${String(number + 1).padStart(2, '0')}@example.invalid`, phone: '',
    address: '', city: '', state: '', zipCode: '', serviceProperties: properties, primaryPropertyId: properties[0].id,
    lifecycle: 'active', isActive: true, emailConsent: false, reviewEmailConsent: false,
    notes: 'Synthetic demonstration contact. No external communication.', totalSpent: 0, totalJobs: 0,
    syntheticTestData: true, isTestRecord: true, demoBatchId: BATCH, createdAt: now, updatedAt: now };
};
const jobFor = (number, ownerId, date, status, now) => {
  const customerNumber = number % 50, customer = customerFor(customerNumber, ownerId, now),
    property = customer.serviceProperties[number % customer.serviceProperties.length], service = services[number % services.length];
  const visitTime = ['08:00','09:00','10:00','11:00','13:00','14:00','15:00'][number % 7];
  const technicianNumber = number >= 100 && number < 114 ? number < 106 ? 0 : (number - 106) % 4 + 1 : number % 5;
  const estimateVisit = number >= 72 && number < 90;
  return { companyId: COMPANY_ID, userId: ownerId, customerId: id('customer', customerNumber + 1), customerName: customer.name,
    customerEmail: customer.email, customerPhone: '', servicePropertyId: property.id, serviceProperty: { ...property, propertyId: property.id },
    address: property.address, latitude: property.latitude, longitude: property.longitude,
    serviceType: service[0], serviceCategory: service[1], totalCost: estimateVisit ? 0 : service[2], taxRate: 0,
    appointmentKind: estimateVisit ? 'estimate_visit' : 'service_job', billable: !estimateVisit, date: day(date), time: visitTime, estimatedDuration: 1,
    assignedTo: id('tech_member', technicianNumber + 1), assignedToUid: id('tech_auth', technicianNumber + 1),
    assignedToName: ['Alex Rivera','Sam Chen','Morgan Lee','Taylor Brooks','Jamie Patel'][technicianNumber],
    status, ...(estimateVisit ? { estimateOutcome: 'quote_needed' } : {}), ...(status === 'completed' ? { completedAt: `${day(date)}T23:00:00.000Z`, completionNotes: `Demo service completed: ${service[0].toLowerCase()}. Site reviewed and left tidy.`, actualWorkDone: `${service[0]} completed at synthetic site.`, actualHours: 1 } : {}),
    notes: 'DEMONSTRATION DATA — no private customer location or contact details.',
    syntheticTestData: true, isTestRecord: true, demoBatchId: BATCH, createdAt: now, updatedAt: now };
};
function planFor(now = new Date(), ownerId = 'owner') {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now).map(part => [part.type, part.value]));
  const today = new Date(`${parts.year}-${parts.month}-${parts.day}T12:00:00Z`);
  const nextMonday = mondayAfter(today);
  const historical = weekdaysBefore(nextMonday, 90).reverse();
  const nextWeek = [0,1,2,3,4].flatMap((offset, weekday) => Array.from({ length: [10,14,10,4,4][weekday] }, () => addDays(nextMonday, offset)));
  const later = Array.from({ length: 18 }, (_, i) => addDays(nextMonday, 7 + Math.floor(i / 6) * 7 + i % 5));
  const dates = [...historical, ...nextWeek, ...later];
  return {
    customers: Array.from({ length: 50 }, (_, i) => ({ id: id('customer', i + 1), data: customerFor(i, ownerId, now.toISOString()) })),
    jobs: dates.map((date, i) => ({ id: id('job', i + 1), data: jobFor(i, ownerId, date, i < 90 ? 'completed' : 'scheduled', now.toISOString()) })),
    representativeWeek: { start: day(nextMonday), end: day(addDays(nextMonday, 4)), dispatchDay: day(addDays(nextMonday, 1)) },
  };
}
function admin() {
  const app = getApps().find(row => row.name === 'bls-demo-seeder') || initializeApp({ projectId: PROJECT, storageBucket: `${PROJECT}.firebasestorage.app`, credential: applicationDefault() }, 'bls-demo-seeder');
  return { app, db: getFirestore(app), auth: getAuth(app) };
}
async function preflight(db) {
  if (process.env.FIRESTORE_EMULATOR_HOST || process.env.FIREBASE_AUTH_EMULATOR_HOST) throw Error('Production demo seeder refuses emulator routing.');
  const [company, review, sms, billing] = await Promise.all([
    db.doc(`companies/${COMPANY_ID}`).get(), db.doc(`rlReviewInvitationSettings/${COMPANY_ID}`).get(),
    db.doc(`rlSmsSettings/${COMPANY_ID}`).get(), db.doc(`rlBillingSettings/${COMPANY_ID}`).get(),
  ]);
  if (!company.exists || company.get('name') !== COMPANY_NAME || !company.get('ownerId') || company.get('isActive') === false) throw Error('Pinned BLS tenant identity does not match.');
  if (review.get('enabled') === true || sms.get('enabled') === true || billing.get('remindersEnabled') === true) throw Error('Customer communication settings require review before demo seeding.');
  return { ownerId: company.get('ownerId'), timeZone: company.get('timeZone') };
}
async function createDemo(db, collection, key, data) {
  const ref = db.doc(`${collection}/${key}`), old = await ref.get();
  if (old.exists) {
    if (old.get('companyId') !== COMPANY_ID || old.get('demoBatchId') !== BATCH) throw Error(`Foreign or unmarked record at ${collection}/${key}`);
    return false;
  }
  await ref.create(data);
  return true;
}
async function ensureTechnicians(db, auth, ownerId, now) {
  const names = ['Alex Rivera','Sam Chen','Morgan Lee','Taylor Brooks','Jamie Patel'];
  let created = 0;
  for (let i = 0; i < names.length; i++) {
    const uid = id('tech_auth', i + 1), email = `bls-demo-tech-${i + 1}@example.invalid`;
    let user;
    try { user = await auth.getUser(uid); } catch (error) { if (error.code !== 'auth/user-not-found') throw error; }
    if (!user) { await auth.createUser({ uid, email, displayName: names[i], emailVerified: true, disabled: true, password: randomBytes(32).toString('base64url') }); created++; }
    else if (user.email !== email || user.disabled !== true) throw Error(`Demo Auth identity ${uid} changed; manual review required.`);
    await createDemo(db, 'users', uid, { companyId: COMPANY_ID, rlCompanyId: COMPANY_ID, name: names[i], email, role: 'technician', syntheticTestData: true, demoBatchId: BATCH, createdAt: now });
    await createDemo(db, 'teamMembers', id('tech_member', i + 1), { companyId: COMPANY_ID, uid, email, emailNormalized: email, name: names[i], role: 'technician', status: 'active', fieldEnabled: true, invitedBy: ownerId, syntheticTestData: true, demoBatchId: BATCH, createdAt: now, updatedAt: now });
  }
  return created;
}
async function seed(app, db, auth, context) {
  const now = new Date(), plan = planFor(now, context.ownerId), counts = { customers: 0, technicians: 0, jobs: 0, templates: 0, plans: 0, inquiries: 0, estimates: 0, invoices: 0, ledger: 0 };
  counts.technicians = await ensureTechnicians(db, auth, context.ownerId, now.toISOString());
  for (const row of plan.customers) if (await createDemo(db, 'customers', row.id, row.data)) counts.customers++;
  for (const row of plan.jobs) if (await createDemo(db, 'jobs', row.id, row.data)) counts.jobs++;
  for (let i = 0; i < services.length; i++) {
    const service = services[i];
    if (await createDemo(db, 'estimateTemplates', id('template', i + 1), { companyId: COMPANY_ID, userId: context.ownerId, name: `${service[0]} demonstration`, serviceType: service[0], description: `Demo scope for ${service[0].toLowerCase()}.`, totalCost: service[2], validityDays: 30, isActive: true, syntheticTestData: true, demoBatchId: BATCH, createdAt: now.toISOString() })) counts.templates++;
  }
  const scope = { uid: context.ownerId, companyId: COMPANY_ID, company: { timeZone: context.timeZone } };
  for (let i = 0; i < 6; i++) {
    const job = plan.jobs[90 + i].data;
    const value = buildInitialPlan(scope, job, { recurrence: { frequency: 'weekly', interval: i % 2 ? 2 : 1 }, preferredTechnicianId: job.assignedTo });
    if (await createDemo(db, 'servicePlans', id('plan', i + 1), { ...value, syntheticTestData: true, demoBatchId: BATCH, createdAt: now.toISOString(), updatedAt: now.toISOString() })) counts.plans++;
  }
  for (let i = 0; i < 8; i++) {
    const customer = plan.customers[i].data, property = customer.serviceProperties[0];
    if (await createDemo(db, 'rlInquiries', id('inquiry', i + 1), { companyId: COMPANY_ID, userId: context.ownerId, customerId: id('customer', i + 1), customerName: customer.name, customerEmail: customer.email, customerPhone: '', servicePropertyId: property.id, propertySnapshot: property, serviceRequested: services[i % services.length][0], serviceCategory: services[i % services.length][1], source: 'website', sourceDetails: 'Synthetic demo inquiry', notes: '', status: i < 3 ? 'new' : 'contacted', followUpDate: day(addDays(now, 3 + i)), followUpMemberId: null, revision: 1, syntheticTestData: true, demoBatchId: BATCH, createdAt: now, updatedAt: now })) counts.inquiries++;
  }
  const authRequest = data => ({ auth: { uid: context.ownerId, token: { companyId: COMPANY_ID, email_verified: true } }, data });
  const photoBytes = require('node:fs').readFileSync(path.resolve(__dirname, '../Marketing/Documents/synthetic-lawn-service.jpg'));
  const photoBase64 = photoBytes.toString('base64');
  const uploadJobPhoto = jobPhotoHandler(db, () => getStorage(app).bucket());
  for (let i = 0; i < 3; i++) {
    const job = plan.jobs[2 + i];
    const operationId = `bls-demo-job-photo-${String(i + 1).padStart(3, '0')}`;
    const existing = await db.doc(`photos/${context.ownerId}_${operationId}`).get();
    await uploadJobPhoto(authRequest({ action: 'upload', jobId: job.id, operationId, base64: photoBase64, caption: 'Synthetic lawn and irrigation service photograph' }));
    if (!existing.exists) counts.jobPhotos = (counts.jobPhotos || 0) + 1;
  }
  const estimates = estimateHandlers(db, { enabled: () => true, emailEnabled: () => false, bucketProvider: () => getStorage(app).bucket() });
  for (let i = 0; i < 18; i++) {
    const source = plan.jobs[72 + i], service = services[(72 + i) % services.length];
    const saved = await estimates.handle(authRequest({ action: 'save', operationId: `bls_demo_estimate_save_${String(i + 1).padStart(3, '0')}`,
      data: { sourceVisitId: source.id, customerId: source.data.customerId, servicePropertyId: source.data.servicePropertyId,
        title: `${service[0]} proposal`, serviceType: service[0], serviceCategory: service[1], scopeOfWork: `Demonstration scope for ${service[0].toLowerCase()} at the synthetic service site.`,
        notes: 'Synthetic demonstration estimate. No real service is offered.', lineItems: [{ kind: 'service', description: service[0], quantity: 1, unitPrice: service[2] }], taxRate: 0, validDays: 30, photoIds: [] } }));
    if (!saved.existing) counts.estimates++;
    if (i < 6) {
      const row = await db.doc(`estimates/${saved.estimate.id}`).get();
      if (row.get('status') === 'draft') await estimates.handle(authRequest({ action: 'review', estimateId: row.id, expectedVersion: row.get('version'), decision: 'approve', comments: 'Synthetic demonstration approval.' }));
    }
    if (i === 6) {
      const photo = await estimates.handle(authRequest({ action: 'photo-upload', estimateId: saved.estimate.id, operationId: 'bls_demo_estimate_photo_007', base64: photoBase64, caption: 'Synthetic irrigation and lawn reference photograph' }));
      const row = await db.doc(`estimates/${saved.estimate.id}`).get();
      if (row.get('version') === 1) await estimates.handle(authRequest({ action: 'save', estimateId: row.id, expectedVersion: 1, operationId: 'bls_demo_estimate_photo_attach_007', data: {
        sourceVisitId: source.id, customerId: source.data.customerId, servicePropertyId: source.data.servicePropertyId,
        title: `${service[0]} proposal`, serviceType: service[0], serviceCategory: service[1], scopeOfWork: `Demonstration scope for ${service[0].toLowerCase()} at the synthetic service site.`,
        notes: 'Synthetic demonstration estimate. No real service is offered.', lineItems: [{ kind: 'service', description: service[0], quantity: 1, unitPrice: service[2] }], taxRate: 0, validDays: 30, photoIds: [photo.id] } }));
      counts.estimatePhotos = 1;
    }
  }
  const invoices = invoiceHandlers(db, { trustedSystem: true });
  const ledger = invoiceLedgerHandlers(db);
  const existingInvoiceIds = new Set((await db.collection('invoices').where('companyId', '==', COMPANY_ID).get()).docs
    .filter(row => row.get('customerId')?.startsWith('bls_demo_customer_')).map(row => row.id));
  for (let i = 0; i < 30; i++) {
    const customerNumber = i + 1, service = services[i % services.length], customer = plan.customers[customerNumber - 1].data;
    const invoice = await invoices.handle(authRequest({ action: 'createManual', customerId: id('customer', customerNumber),
      lineItems: [{ description: `DEMONSTRATION — ${service[0]}`, quantity: 1, unitPrice: service[2] }], taxRate: 0,
      servicePropertyAddress: customer.serviceProperties[0].address, customerFacingSummary: 'Synthetic demonstration invoice. No real service or payment.', paymentTerms: 'Demonstration only — do not pay.', dueInDays: 30,
      operationId: `bls_demo_invoice_create_${String(i + 1).padStart(3, '0')}` }));
    if (!existingInvoiceIds.has(invoice.invoiceId)) counts.invoices++;
    const target = db.doc(`invoices/${invoice.invoiceId}`);
    const advance = async status => { const before = await target.get(); const rank = { draft: 0, awaiting_approval: 1, approved: 2, issued: 3, partially_paid: 4, paid: 5, void: 6 };
      if (before.get('status') === status || status !== 'void' && rank[before.get('status')] >= rank[status]) return;
      await invoices.handle(authRequest({ action: 'status', invoiceId: target.id, expectedRevision: before.get('revision'), status, operationId: `bls_demo_invoice_${status}_${String(i + 1).padStart(3, '0')}` })); };
    if (i >= 6) await advance('awaiting_approval');
    if (i >= 10 && i < 28) await advance('approved');
    if (i >= 14 && i < 28) await advance('issued');
    if (i === 28 || i === 29) await advance('void');
    if (i >= 14 && i < 24) {
      const current = await target.get();
      if (current.get('paidCents') === 0 && current.get('status') === 'issued') {
        const amountCents = i < 19 ? current.get('totalCents') : Math.floor(current.get('totalCents') / 2);
        await ledger.handle(authRequest({ action: 'record', method: 'cash', allocations: [{ invoiceId: target.id, amountCents }], operationId: `bls_demo_payment_record_${String(i + 1).padStart(3, '0')}` })); counts.ledger++;
      }
    }
  }
  counts.weeklyJobs = await refreshWeeklySchedule(db, context.ownerId, plan);
  return { counts, week: plan.representativeWeek };
}
async function refreshWeeklySchedule(db, ownerId, plan) {
  const week = plan.representativeWeek;
  const rows = await db.collection('jobs').where('companyId', '==', COMPANY_ID).where('date', '>=', week.start).where('date', '<=', week.end).get();
  const existing = rows.docs.filter(row => row.get('status') === 'scheduled' && !row.get('deletedAt'));
  if (existing.length >= 42) return 0;
  const signatures = new Set(existing.map(row => `${row.get('date')}:${row.get('customerId')}:${row.get('time')}:${row.get('serviceType')}`));
  let created = 0;
  for (let i = 0; i < 42 && existing.length + created < 42; i++) {
    const sample = plan.jobs[90 + i].data;
    const signature = `${sample.date}:${sample.customerId}:${sample.time}:${sample.serviceType}`;
    if (signatures.has(signature)) continue;
    const key = `bls_demo_week_${sample.date.replaceAll('-', '')}_${String(i + 1).padStart(3, '0')}`;
    if (await createDemo(db, 'jobs', key, { ...sample, userId: ownerId })) created++;
    signatures.add(signature);
  }
  return created;
}
async function verify(app, db, context) {
  const collections = ['customers','teamMembers','jobs','estimateTemplates','servicePlans','rlInquiries','estimates','invoices','rlFinancialLedger','photos','rlEstimatePhotos'];
  const counts = {};
  const estimateIds = new Set(Array.from({ length: 18 }, (_, i) => hash(`${COMPANY_ID}:estimate-visit:${id('job', 73 + i)}`)));
  const documents = {};
  for (const name of collections) {
    const rows = await db.collection(name).where('companyId', '==', COMPANY_ID).get();
    documents[name] = rows.docs.filter(row => row.get('demoBatchId') === BATCH || name === 'estimates' && row.get('sourceVisitId')?.startsWith('bls_demo_job_') || ['invoices','rlFinancialLedger'].includes(name) && row.get('customerId')?.startsWith('bls_demo_customer_') || name === 'photos' && row.get('jobId')?.startsWith('bls_demo_job_') || name === 'rlEstimatePhotos' && estimateIds.has(row.get('estimateId')));
    counts[name] = documents[name].length;
  }
  const customers = new Map(documents.customers.map(row => [row.id, row.data()]));
  const members = new Set(documents.teamMembers.map(row => row.id));
  const jobs = documents.jobs.map(row => ({ id: row.id, ...row.data() }));
  const jobIds = new Set(jobs.map(row => row.id));
  const plan = planFor(new Date(), context.ownerId);
  const dispatch = jobs.filter(row => row.date === plan.representativeWeek.dispatchDay && row.status === 'scheduled');
  const week = jobs.filter(row => row.date >= plan.representativeWeek.start && row.date <= plan.representativeWeek.end && row.status === 'scheduled');
  const brokenJobs = jobs.filter(row => !customers.has(row.customerId) || !members.has(row.assignedTo)
    || !customers.get(row.customerId)?.serviceProperties?.some(property => property.id === row.servicePropertyId));
  const invoices = documents.invoices.map(row => ({ id: row.id, ...row.data() }));
  const ledger = documents.rlFinancialLedger.map(row => row.data());
  const ledgerTotals = new Map();
  for (const entry of ledger) ledgerTotals.set(entry.invoiceId, (ledgerTotals.get(entry.invoiceId) || 0) + (entry.kind === 'record' ? entry.amountCents : entry.kind === 'reverse' && entry.reversesKind === 'record' ? entry.amountCents : 0));
  const brokenInvoices = invoices.filter(row => !customers.has(row.customerId) || row.financialVersion !== 2 || !Number.isSafeInteger(row.totalCents)
    || row.totalCents !== (row.paidCents || 0) + (row.creditCents || 0) + (row.balanceCents || 0)
    || (ledgerTotals.get(row.id) || 0) !== (row.paidCents || 0)
    || ['issued','partially_paid','paid'].includes(row.status) && row.issuedSnapshot?.totalCents !== row.totalCents);
  const numbers = invoices.map(row => row.invoiceNumber).filter(Boolean);
  const photoRows = [...documents.photos, ...documents.rlEstimatePhotos];
  const photoObjects = await Promise.all(photoRows.map(row => getStorage(app).bucket().file(row.get('storagePath')).exists().then(result => result[0])));
  const [mail, sms, reviews] = await Promise.all(['rlMail','rlSmsOutbox','rlReviewInvitations'].map(name => db.collection(name).where('companyId', '==', COMPANY_ID).get()));
  const communications = { email: mail.docs.filter(row => row.get('invoiceId') && invoices.some(invoice => invoice.id === row.get('invoiceId')) || row.get('jobId')?.startsWith('bls_demo_job_')).length,
    sms: sms.docs.filter(row => row.get('jobId')?.startsWith('bls_demo_job_')).length,
    reviewInvitations: reviews.docs.filter(row => row.get('jobId')?.startsWith('bls_demo_job_')).length };
  const invoiceStatuses = Object.fromEntries([...new Set(invoices.map(row => row.status))].sort().map(status => [status, invoices.filter(row => row.status === status).length]));
  return { project: PROJECT, companyId: COMPANY_ID, companyName: COMPANY_NAME, ownerPresent: !!context.ownerId, counts,
    representativeWeek: { ...plan.representativeWeek, scheduled: week.length, dispatchJobs: dispatch.length, maxStopsForOneTechnician: Math.max(...[...members].map(member => dispatch.filter(row => row.assignedTo === member).length)) },
    integrity: { brokenJobLinks: brokenJobs.length, brokenInvoiceBalancesOrAllocations: brokenInvoices.length,
      duplicateInvoiceNumbers: numbers.length - new Set(numbers).size, missingPhotoObjects: photoObjects.filter(exists => !exists).length,
      estimateSourceLinksMissing: documents.estimates.filter(row => !jobIds.has(row.get('sourceVisitId'))).length,
      servicePlanCustomerLinksMissing: documents.servicePlans.filter(row => !customers.has(row.get('customerId'))).length }, invoiceStatuses, communications };
}
async function main() {
  const mode = process.argv[2] || '--dry-run';
  if (!['--dry-run','--apply','--verify'].includes(mode) || process.argv.length > 3) throw Error('Choose --dry-run, --apply or --verify.');
  const { app, db, auth } = admin();
  const context = await preflight(db);
  if (mode === '--dry-run') { const plan = planFor(new Date(), context.ownerId); console.log(JSON.stringify({ mode, companyId: COMPANY_ID, companyName: COMPANY_NAME, customers: plan.customers.length, jobs: plan.jobs.length, week: plan.representativeWeek, intended: { technicians: 5, templates: 6, plans: 6, inquiries: 8, invoices: 30 }, note: 'No writes performed; demo emails use example.invalid and phones are blank.' }, null, 2)); return; }
  if (mode === '--apply') console.log(JSON.stringify({ mode, result: await seed(app, db, auth, context) }, null, 2));
  console.log(JSON.stringify({ mode: 'verify', result: await verify(app, db, context) }, null, 2));
}
if (require.main === module) main().catch(error => { console.error(`Demo seeding stopped: ${error.message}`); process.exitCode = 1; });
module.exports = { planFor, customerFor, jobFor, siteFor, services, COMPANY_ID, BATCH };
