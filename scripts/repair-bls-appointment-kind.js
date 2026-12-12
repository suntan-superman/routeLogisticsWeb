/* Targeted, idempotent repair for the BLS demonstration seeder's former
 * `service_job` classification. Dry run is the default. */
const { createRequire } = require('node:module');
const path = require('node:path');
const requireFunctions = createRequire(path.resolve(__dirname, '../functions/package.json'));
const { initializeApp, applicationDefault } = requireFunctions('firebase-admin/app');
const { getFirestore } = requireFunctions('firebase-admin/firestore');

const PROJECT = 'mi-factotum-field-service';
const COMPANY = 'lpjGmKzvYsI2PhiL0HUZ';
const BATCH = 'bls-demo-v1';

async function main() {
  const mode = process.argv[2] || '--dry-run';
  if (!['--dry-run', '--apply', '--audit-all'].includes(mode) || process.argv.length > 3) throw Error('Use --dry-run, --apply, or --audit-all.');
  if (process.env.FIRESTORE_EMULATOR_HOST) throw Error('This utility requires an explicit production data review.');
  const app = initializeApp({ projectId: PROJECT, credential: applicationDefault() }, 'bls-kind-repair');
  const db = getFirestore(app);
  if (mode === '--audit-all') {
    const jobs = await db.collection('jobs').select('companyId', 'appointmentKind').get();
    const byCompany = {};
    for (const job of jobs.docs) {
      const companyId = job.get('companyId') || '(unassociated legacy)';
      const group = byCompany[companyId] ||= { total: 0, service: 0, estimateVisit: 0, missing: 0, invalid: 0 };
      group.total++;
      const kind = job.get('appointmentKind');
      if (kind === 'service') group.service++;
      else if (kind === 'estimate_visit') group.estimateVisit++;
      else if (!kind) group.missing++;
      else group.invalid++;
    }
    await Promise.all(Object.keys(byCompany).filter(id => id !== '(unassociated legacy)').map(async id => {
      const company = await db.doc(`companies/${id}`).get();
      byCompany[id].companyName = company.exists ? company.get('name') || '(unnamed)' : '(company record absent)';
    }));
    console.log(JSON.stringify({ mode, byCompany }, null, 2));
    return;
  }
  const company = await db.doc(`companies/${COMPANY}`).get();
  if (!company.exists || company.get('name') !== 'Bakersfield Lawncare Service') throw Error('Pinned company does not match.');
  const rows = await db.collection('jobs').where('companyId', '==', COMPANY).get();
  const counts = { total: rows.size, validService: 0, validEstimate: 0, obsoleteSynthetic: 0, generatedSynthetic: 0, otherInvalid: 0, repaired: 0 };
  const affected = [];
  const otherInvalid = [];
  for (const row of rows.docs) {
    const kind = row.get('appointmentKind');
    if (kind === 'service') counts.validService++;
    else if (kind === 'estimate_visit') counts.validEstimate++;
    else if (kind === 'service_job' && row.get('syntheticTestData') === true && row.get('demoBatchId') === BATCH) {
      counts.obsoleteSynthetic++;
      affected.push(row);
    } else if (!kind && row.id.startsWith('rl_plan_bls_demo_plan_') && row.get('servicePlanId') && row.get('companyId') === COMPANY && String(row.get('customerId') || '').startsWith('bls_demo_customer_')) {
      const plan = await db.doc(`servicePlans/${row.get('servicePlanId')}`).get();
      if (plan.exists && plan.get('companyId') === COMPANY && plan.get('demoBatchId') === BATCH && plan.get('customerId') === row.get('customerId')) {
        counts.generatedSynthetic++; affected.push(row); continue;
      }
      counts.otherInvalid++; otherInvalid.push({ id: row.id, kind: null, synthetic: false });
    } else { counts.otherInvalid++; otherInvalid.push({ id: row.id, kind: kind || null, synthetic: row.get('syntheticTestData') === true }); }
  }
  if (mode === '--apply') {
    for (const row of affected) {
      await row.ref.update({ appointmentKind: 'service' }, { lastUpdateTime: row.updateTime });
      counts.repaired++;
    }
  }
  console.log(JSON.stringify({ mode, companyId: COMPANY, ...counts, affectedIds: affected.map(row => row.id), otherInvalid }, null, 2));
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
