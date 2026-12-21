const { test, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createRequire } = require('node:module');
const mobile = createRequire(path.resolve(__dirname, '../routeLogisticsMobile/package.json'));
const web = createRequire(path.resolve(__dirname, '../routeLogisticsWeb/package.json'));
const React = mobile('react');
const { create, act } = mobile('react-test-renderer');
const { transformSync } = web('esbuild');
global.IS_REACT_ACT_ENVIRONMENT = true;
let tree, calls, saved, pending, failure, availability;
const source = fs.readFileSync(path.resolve(__dirname, '../routeLogisticsWeb/src/components/DispatchAppointmentChange.jsx'), 'utf8');
const compiled = transformSync(source, { loader: 'jsx', format: 'cjs' }).code;
function load() {
  const module = { exports: {} };
  const mocked = name => {
    if (name === 'react') return React;
    if (name.endsWith('/TechnicianAvailability')) return { __esModule: true, default: props => { availability = props; return React.createElement('select', { 'aria-label': 'Assigned technician', value: props.memberId, onChange: event => props.onMemberChange(event.target.value) }, React.createElement('option', { value: 'tech-one' }, 'Technician One'), React.createElement('option', { value: 'tech-two' }, 'Technician Two')); } };
    if (name.endsWith('/SelectControl')) return { __esModule: true, default: props => React.createElement('select', { 'aria-label': props['aria-label'], value: props.value, onChange: props.onChange }, props.children) };
    if (name.endsWith('/TimeSelect')) return { __esModule: true, default: props => React.createElement('input', { 'aria-label': props.label, value: props.value, onChange: event => props.onChange(event.target.value) }) };
    if (name.endsWith('/workspaceApi')) return { callWorkspace: async (operation, data) => { calls.push({ operation, data }); if (pending) await pending; if (failure) throw failure; return { id: data.id }; } };
    if (name.endsWith('/technicianDisplayName')) return { technicianDisplayName: (row, fallback) => row?.name || row?.assignedToName || row?.email || fallback };
    if (name.endsWith('/presentation')) return { formatDuration: hours => hours === 1 ? '1 hour' : `${hours} hours` };
    if (name.endsWith('/dispatch')) return { isPastAppointment: date => date < '2026-12-21' };
    throw Error(`Unexpected dependency ${name}`);
  };
  new Function('React', 'require', 'module', 'exports', compiled)(React, mocked, module, module.exports);
  return module.exports.default;
}
const Component = load();
const job = { id: 'bls-synthetic-job', customerName: 'Synthetic customer', appointmentKind: 'service', serviceType: 'Lawn maintenance', serviceCategory: 'Lawn care', date: '2030-12-15', time: '09:00', estimatedDuration: 1, assignedTo: 'tech-one', assignedToName: 'Technician One', status: 'scheduled', updatedAt: 'revision-1' };
const team = [{ id: 'tech-one', name: 'Technician One' }, { id: 'tech-two', name: 'Technician Two' }];
const input = label => tree.root.findAll(node => node.type === 'input' && node.props['aria-label'] === label)[0];
const select = label => tree.root.findAll(node => node.type === 'select' && node.props['aria-label'] === label)[0];
const button = label => tree.root.findAll(node => node.type === 'button' && node.children.join('') === label)[0];
const submit = () => tree.root.findByType('form').props.onSubmit({ preventDefault() {} });
const mount = async (overrides = {}) => {
  calls = []; saved = 0; pending = null; failure = null;
  await act(async () => { tree = create(React.createElement(Component, { job: { ...job, ...overrides }, team, companyId: 'bls', onClose() {}, onSaved: async () => { saved++; } })); });
};
afterEach(async () => { if (tree) await act(async () => tree.unmount()); tree = null; });

test('selecting another technician opens a review and cancellation makes no write', async () => {
  await mount();
  await act(async () => select('Assigned technician').props.onChange({ target: { value: 'tech-two' } }));
  assert.equal(calls.length, 0); assert.equal(button('Confirm changes').props.disabled, false);
  assert.match(JSON.stringify(tree.toJSON()), /Technician One.*Technician Two/);
  await act(async () => button('Cancel').props.onClick()); assert.equal(calls.length, 0);
});
test('assignment-only and schedule-only changes use the existing checked operations', async () => {
  await mount();
  await act(async () => select('Assigned technician').props.onChange({ target: { value: 'tech-two' } }));
  await act(submit); assert.equal(calls.length, 1); assert.equal(saved, 1);
  assert.deepEqual(calls[0], { operation: 'rlManageJob', data: { action: 'assign', id: job.id, memberId: 'tech-two', job: {}, expectedVersion: job.updatedAt } });
  await act(async () => tree.unmount()); tree = null;
  await mount();
  await act(async () => input('Appointment date').props.onChange({ target: { value: '2030-12-12' } }));
  await act(async () => input('Appointment time').props.onChange({ target: { value: '10:30' } }));
  assert.equal(availability.date, '2030-12-12'); assert.equal(availability.time, '10:30'); assert.equal(availability.jobId, job.id);
  await act(submit); assert.equal(calls.length, 1); assert.equal(calls[0].data.action, 'update'); assert.equal(calls[0].data.job.assignedTo, 'tech-one'); assert.equal(calls[0].data.job.date, '2030-12-12'); assert.equal(calls[0].data.job.time, '10:30'); assert.equal(calls[0].data.job.estimatedDuration, undefined);
});
test('duplicate confirmation is suppressed and a scheduling rejection retains the proposal', async () => {
  await mount(); await act(async () => input('Appointment date').props.onChange({ target: { value: '2030-12-12' } }));
  let release; pending = new Promise(resolve => { release = resolve; });
  let first; await act(async () => { first = submit(); submit(); }); assert.equal(calls.length, 1);
  await act(async () => { release(); await first; }); assert.equal(saved, 1);
  await act(async () => tree.unmount()); tree = null;
  await mount(); await act(async () => input('Appointment date').props.onChange({ target: { value: '2030-12-12' } }));
  failure = Error('Technician already has a scheduled appointment.'); await act(submit);
  assert.equal(saved, 0); assert.equal(input('Appointment date').props.value, '2030-12-12'); assert.match(JSON.stringify(tree.toJSON()), /already has a scheduled appointment/);
});
test('missing legacy classification requires explicit selection before rescheduling', async () => {
  await mount({ appointmentKind: undefined }); await act(async () => input('Appointment date').props.onChange({ target: { value: '2030-12-12' } }));
  await act(submit); assert.equal(calls.length, 0);
  await act(async () => select('Appointment kind').props.onChange({ target: { value: 'service' } }));
  await act(submit); assert.equal(calls[0].data.job.appointmentKind, 'service');
});
test('a past appointment change requires acknowledgment and records its reason', async () => {
  await mount({ date: '2026-12-18', time: '09:00' });
  await act(async () => select('Assigned technician').props.onChange({ target: { value: 'tech-two' } }));
  assert.match(JSON.stringify(tree.toJSON()), /proposed appointment is in the past/);
  await act(submit);
  assert.equal(calls.length, 0);
  const acknowledgment = tree.root.findAll(node => node.type === 'input' && node.props.type === 'checkbox')[0];
  await act(async () => acknowledgment.props.onChange({ target: { checked: true } }));
  await act(submit);
  assert.equal(calls.length, 1);
  assert.match(calls[0].data.job.revisions[0].reason, /Past appointment intentionally confirmed/);
});
