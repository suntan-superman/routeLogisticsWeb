const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const React = require('react');
const { create, act } = require('react-test-renderer');
const babel = require('@babel/core');
const { reviewJobConflict, applyReviewedJobConflict } = require('../services/jobConflictRecoveryCore');
global.IS_REACT_ACT_ENVIRONMENT = true;

function mountScenario({ patch, serverChanges = {}, initiallyDisabled = false }) {
  const jobId = 'theo-job', completionId = 'saved-completion', claims = { companyId: 'demo', role: 'technician', membershipId: 'priya' };
  const job = { id: jobId, companyId: 'demo', assignedTo: 'priya', status: 'scheduled', updatedAt: 'v2', workNotes: '', ...serverChanges };
  const rows = [
    { id: 'earlier-operation', kind: 'job', jobId, state: 'conflict', submittedAt: 1, serverVersion: 'v2',
      expectedVersion: 'v1', patch: { ...patch }, server: { status: job.status, notes: job.workNotes } },
    { id: completionId, kind: 'job', jobId, state: 'pending', attempts: 0, versionDependency: 'earlier-operation',
      expectedVersion: 'v1', patch: { status: 'completed', actualWorkDone: 'Done', actualHours: 1 } },
  ];
  let acceptedCompletions = 0, acceptedEarlier = 0, resolved = 0, authorizationReads = 0;
  const review = async () => reviewJobConflict(rows[0], rows.find(row => row.id === completionId), job, claims, 'uid');
  const resolve = async (_job, _completion, action, reviewed) => {
    const fresh = await review();
    assert.deepEqual(fresh, reviewed);
    const result = applyReviewedJobConflict(rows, fresh, action, 'replacement-operation', 123);
    if (!result.reconciled) {
      const replacement = rows.find(row => row.id === result.operationId);
      assert.equal(replacement.expectedVersion, job.updatedAt);
      acceptedEarlier++; replacement.state = 'synced'; replacement.serverVersion = 'v3'; job.updatedAt = 'v3';
      rows.find(row => row.id === completionId).expectedVersion = 'v3';
    }
    const completion = rows.find(row => row.id === completionId);
    assert.equal(rows.find(row => row.id === completion.versionDependency).state, 'synced');
    assert.equal(completion.expectedVersion, job.updatedAt);
    completion.state = 'synced'; job.status = 'completed'; acceptedCompletions++;
    return result;
  };
  const filename = path.resolve(__dirname, '../components/JobConflictRecovery.js'), module = { exports: {} };
  const source = babel.transformSync(fs.readFileSync(filename, 'utf8'), { filename, configFile: false, babelrc: false,
    presets: [[require.resolve('babel-preset-expo'), { jsxRuntime: 'classic' }]], plugins: [require.resolve('@babel/plugin-transform-modules-commonjs')] }).code;
  const requireMock = name => {
    if (name.startsWith('@babel/runtime/')) return require(name);
    if (name === 'react') return React;
    if (name === 'react-native') return { View: 'View', Text: 'Text' };
    if (name === '../theme/ThemeProvider') return { useTheme: () => ({ palette: { text: '#fff', secondary: '#bbb', border: '#555', danger: '#f77' } }) };
    if (name === './Glass') return { GlassButton: props => React.createElement('Button', props) };
    if (name === './MobileUI') return {
      InlineNotice: props => React.createElement('Notice', props, props.message || props.children),
      SectionHeader: props => React.createElement('Heading', props, props.title, props.subtitle),
    };
    if (name === '../services/offline') return { reviewBlockingJobConflict: review, resolveBlockingJobConflict: resolve };
    throw new Error(`Unexpected dependency: ${name}`);
  };
  new Function('require', 'module', 'exports', source)(requireMock, module, module.exports);
  let screen;
  let disabled = initiallyDisabled;
  const props = () => ({ jobId, completionId, disabled,
    disabledReason: disabled ? 'You are Off Duty. Start your shift to change this job.' : '',
    onRefreshAuthorization: async () => { authorizationReads++; disabled = false; },
    onResolved: () => { resolved++; } });
  const start = async () => { await act(async () => { screen = create(React.createElement(module.exports.default, props())); }); return screen; };
  const rerender = async () => act(async () => screen.update(React.createElement(module.exports.default, props())));
  const press = async title => {
    const button = screen.root.findAll(node => node.type === 'Button' && node.props.title === title)[0];
    assert.ok(button, `Missing rendered action: ${title}`); assert.equal(!!button.props.disabled, false);
    await act(async () => button.props.onPress());
  };
  return { start, press, rerender, rows, job, get authorizationReads() { return authorizationReads; }, get acceptedCompletions() { return acceptedCompletions; },
    get acceptedEarlier() { return acceptedEarlier; }, get resolved() { return resolved; },
    rendered: () => JSON.stringify(screen.toJSON()), unmount: async () => act(async () => screen.unmount()) };
}

test('rendered screen reconciles already satisfied work and completes once with original completion ID', async () => {
  const scenario = mountScenario({ patch: { notes: 'Saved work' }, serverChanges: { workNotes: 'Saved work' } });
  await scenario.start();
  assert.match(scenario.rendered(), /Already matches/);
  assert.match(scenario.rendered(), /Saved work/);
  await scenario.press('Reconcile matching saved change');
  assert.match(scenario.rendered(), /Confirm that every saved value/);
  await scenario.press('Confirm reconciliation');
  assert.equal(scenario.job.status, 'completed'); assert.equal(scenario.acceptedCompletions, 1);
  assert.equal(scenario.acceptedEarlier, 0); assert.equal(scenario.rows.length, 2);
  assert.equal(scenario.rows[1].id, 'saved-completion');
  await scenario.unmount();
});

test('rendered screen reviews unsent changes, resubmits once, then completes after server ACK', async () => {
  const scenario = mountScenario({ patch: { status: 'in-progress', notes: 'Saved work' } });
  await scenario.start();
  assert.match(scenario.rendered(), /On server/);
  assert.match(scenario.rendered(), /in-progress/);
  await scenario.press('Review resubmission');
  await scenario.press('Confirm resubmission');
  assert.equal(scenario.acceptedEarlier, 1); assert.equal(scenario.acceptedCompletions, 1);
  assert.equal(scenario.rows.length, 3); assert.equal(scenario.rows[0].supersededBy, 'replacement-operation');
  assert.equal(scenario.rows[2].id, 'saved-completion');
  assert.doesNotMatch(scenario.rendered(), /Confirm resubmission/);
  await scenario.unmount();
});

test('rendered screen denies recovery after reassignment and retains saved work', async () => {
  const scenario = mountScenario({ patch: { notes: 'Unsynchronized work' }, serverChanges: { assignedTo: 'other' } });
  await scenario.start();
  assert.match(scenario.rendered(), /no longer assigned/);
  assert.doesNotMatch(scenario.rendered(), /Confirm resubmission/);
  assert.equal(scenario.rows[0].state, 'conflict'); assert.equal(scenario.rows[1].state, 'pending');
  await scenario.unmount();
});

test('refresh checks shift authorization and makes recovery available after an authorized shift starts', async () => {
  const scenario = mountScenario({ patch: { notes: 'Saved technician notes' }, initiallyDisabled: true });
  await scenario.start();
  assert.match(scenario.rendered(), /Off Duty/);
  const blocked = scenario.rendered();
  assert.match(blocked, /Review resubmission/);
  await scenario.press('Refresh conflict review');
  await scenario.rerender();
  assert.equal(scenario.authorizationReads, 1);
  assert.doesNotMatch(scenario.rendered(), /Off Duty/);
  await scenario.press('Review resubmission');
  await scenario.press('Confirm resubmission');
  assert.equal(scenario.acceptedCompletions, 1);
  await scenario.unmount();
});
