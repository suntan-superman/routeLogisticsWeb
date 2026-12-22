const { test } = require('node:test');
const assert = require('node:assert/strict');
const { projectJob, projectCustomer } = require('./workData');
test('assigned-job projection keeps shared dispatch instructions separate from technician work notes and private/pricing fields', () => {
  const data = { companyId: 'test-company', assignedTo: 'test-technician', notes: 'Gate 2468; keep pets indoors', workNotes: 'Technician inspected the side gate', totalCost: 150, invoiceBalance: 80, privateNotes: 'PRIVATE BILLING', billingNotes: 'PRIVATE FINANCE', internalNotes: 'PRIVATE INTERNAL', description: 'PRIVATE PRICING DESCRIPTION', scopeOfWork: 'PRIVATE PRICING SCOPE', revisions: [{ price: 500 }] };
  const original = JSON.stringify(data), view = projectJob('test-job', data, 'technician');
  assert.equal(view.dispatchNotes, data.notes); assert.equal(view.workNotes, data.workNotes); assert.equal(view.notes, data.workNotes);
  for (const key of ['totalCost', 'invoiceBalance', 'privateNotes', 'billingNotes', 'internalNotes', 'description', 'scopeOfWork', 'revisions']) assert.equal(view[key], undefined);
  assert.equal(JSON.stringify(view).includes('PRIVATE'), false); assert.equal(JSON.stringify(data), original);
});
test('manager financial access does not expose unrelated private job notes', () => {
  const data = { notes: 'Gate code provided by dispatcher', workNotes: 'Technician visit log', totalCost: 150, invoiceBalance: 80, privateNotes: 'PRIVATE', billingNotes: 'PRIVATE' };
  const manager = projectJob('test-job', data, 'manager'); assert.equal(manager.dispatchNotes, data.notes); assert.equal(manager.notes, data.notes); assert.equal(manager.totalCost, 150); assert.equal(manager.invoiceBalance, 80); assert.equal(manager.privateNotes, undefined); assert.equal(manager.billingNotes, undefined);
  for (const role of ['owner', 'admin']) { const view = projectJob('test-job', data, role); assert.equal(view.dispatchNotes, data.notes); assert.equal(view.invoiceBalance, 80); }
});
test('job detail grants scoped operational revisions to a manager but not to a technician or list projection', () => {
  const data = { companyId: 'company', isModified: true, revisions: [{ at: '2026-12-22T17:40:00Z', by: 'Demo Manager', reason: 'Customer requested change', changes: [
    { field: 'date', from: '2026-12-24', to: '2026-12-23' }, { field: 'assignedTo', from: 'priya', to: 'marcus' }, { field: 'privateNotes', from: 'SECRET', to: 'SECRET' },
  ] }] };
  const detail = projectJob('job', data, 'manager', { includeHistory: true });
  assert.equal(detail.isModified, true); assert.equal(detail.revisions.length, 1);
  assert.deepEqual(detail.revisions[0].changes.map(row => row.field), ['date', 'assignedTo']);
  assert.equal(JSON.stringify(detail).includes('SECRET'), false);
  assert.equal(projectJob('job', data, 'manager').revisions, undefined);
  assert.equal(projectJob('job', data, 'technician', { includeHistory: true }).revisions, undefined);
});
test('missing or nonscalar dispatch notes do not fall back to customer/private/work notes', () => {
  for (const notes of [undefined, null, false, 42, { privateFinancialNotes: 'PRIVATE' }]) {
    const view = projectJob('test-job', { notes, workNotes: 'Work log', privateNotes: 'PRIVATE', customerNotes: 'PRIVATE' }, 'technician');
    assert.equal(view.dispatchNotes, ''); assert.equal(view.notes, 'Work log'); assert.equal(JSON.stringify(view).includes('PRIVATE'), false);
  }
  assert.equal(projectJob('test-job', { notes: 'Dispatch instructions' }, 'technician').notes, '');
});
test('customer service instructions remain available while private customer notes and balances stay hidden', () => {
  const view = projectCustomer('test-customer', { name: 'Synthetic customer', notes: 'PRIVATE BILLING', serviceInstructions: 'Keep the gate closed', invoiceBalance: 50, history: ['PRIVATE'] }, 'technician');
  assert.equal(view.serviceInstructions, 'Keep the gate closed'); assert.equal(view.notes, undefined); assert.equal(view.invoiceBalance, undefined); assert.equal(view.history, undefined);
});
test('customer property summary uses selected primary and deduplicates legacy address', () => {
  const customer = { companyId: 'tenant-a', address: '100 Example St', city: 'Bakersfield', state: 'CA', serviceProperties: [
    { id: 'duplicate', address: '100 Example St, Bakersfield, CA' },
    { id: 'second', address: '200 Example St, Bakersfield, CA' },
  ], primaryPropertyId: 'second' };
  const view = projectCustomer('customer-a', customer, 'manager');
  assert.equal(view.propertySummary.primaryAddress, '200 Example St, Bakersfield, CA');
  assert.equal(view.propertySummary.count, 2);
  assert.equal(view.serviceProperties, undefined);
});

test('closed-day scheduling reason reaches management without leaking private metadata to technicians', () => {
  const job = { status: 'scheduled', date: '2030-01-06', rescheduleRequired: true, schedulingAttention: { code: 'closed-day', reason: 'Company closed on Sunday', suggestedDate: '2030-01-07', privateNote: 'PRIVATE' } };
  for (const role of ['owner', 'admin', 'manager']) {
    const view = projectJob('held-job', job, role);
    assert.equal(view.schedulingAttention.suggestedDate, '2030-01-07');
    if (role === 'manager') assert.equal(view.schedulingAttention.privateNote, undefined);
  }
  assert.equal(projectJob('held-job', job, 'technician').schedulingAttention, undefined);
});


test('safe reassignment and original visit-time summaries reach field and management without private metadata',()=>{
  const data={departureExceptionReason:'Customer requested an immediate departure.',reassignmentRequest:{id:'request',status:'pending',revision:1,reason:'vehicle',notes:'Cannot travel',requestedAt:'2030-01-01T00:00:00Z',requestedBy:'tech',assignmentUid:'private-identity'},visitEvidence:{arrivedAt:'2030-01-01T00:00:00Z',lastEventType:'arrival',latitude:35,privateNote:'PRIVATE'}};
  for(const role of ['owner','admin','manager','technician']){const view=projectJob('job',data,role);assert.equal(view.reassignmentRequest.id,'request');assert.equal(view.reassignmentRequest.revision,1);assert.equal(view.reassignmentRequest.assignmentUid,undefined);assert.equal(view.visitEvidence.arrivedAt,data.visitEvidence.arrivedAt);assert.equal(view.departureExceptionReason,data.departureExceptionReason);assert.equal(view.visitEvidence.latitude,undefined);assert.equal(view.visitEvidence.privateNote,undefined);}
});
