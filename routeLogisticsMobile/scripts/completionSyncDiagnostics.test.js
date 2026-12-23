const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const React = require('react');
const { create, act } = require('react-test-renderer');
const babel = require('@babel/core');
global.IS_REACT_ACT_ENVIRONMENT = true;

test('pending completion diagnostics render real snapshot fields and copy only sanitized metadata', async () => {
  let copied = null;
  const snapshot = {
    diagnosticVersion: 1, capturedAt: '2026-12-23T18:09:27.000Z', jobId: 'synthetic-job',
    workspace: { companyId: 'demo-company', role: 'technician', membershipId: 'demo-member', emailVerified: true },
    appState: 'active', network: { isConnected: true, isInternetReachable: null, offline: true },
    worker: { running: false, accountPaused: false },
    completion: { id: 'saved-operation', state: 'pending', attempts: 0, nextAttempt: 0, retryEligible: true,
      submittedAt: null, versionDependency: null, errorCode: null },
    blockers: { criticalAcknowledgment: false, earlierOperation: { id: 'earlier-job', kind: 'job', state: 'conflict', errorCode: null,
      patchFields: ['notes', 'status'], intendedStatus: 'in-progress', expectedVersion: 'v1', serverVersion: 'v2',
      submittedAt: 123, serverMatches: { notes: false, status: false } }, versionDependencyState: 'conflict' },
    photos: [{ id: 'failed-photo', state: 'failed', attempts: 1, uploadedAt: null, errorCode: 'photo-missing' }],
    decisions: [{ at: '2026-12-23T18:09:27.000Z', jobId: 'synthetic-job', decision: 'resume-worker-skipped-offline', operationId: 'saved-operation' }],
  };
  const filename = path.resolve(__dirname, '../components/CompletionSyncDiagnostics.js'), module = { exports: {} };
  const source = babel.transformSync(fs.readFileSync(filename, 'utf8'), { filename, configFile: false, babelrc: false,
    presets: [[require.resolve('babel-preset-expo'), { jsxRuntime: 'classic' }]], plugins: [require.resolve('@babel/plugin-transform-modules-commonjs')] }).code;
  const requireMock = name => {
    if (name.startsWith('@babel/runtime/')) return require(name);
    if (name === 'react') return React;
    if (name === 'react-native') return { View: 'View', Text: 'Text' };
    if (name === 'expo-clipboard') return { setStringAsync: async value => { copied = value; } };
    if (name === '../theme/ThemeProvider') return { useTheme: () => ({ palette: { text: '#fff' } }) };
    if (name === './Glass') return { GlassButton: props => React.createElement('Button', props) };
    if (name === './MobileUI') return {
      InlineNotice: props => React.createElement('Notice', props, props.message || props.children),
      SectionHeader: props => React.createElement('Heading', props, props.title, props.subtitle),
    };
    if (name === '../services/offline') return { completionSyncDiagnostics: async () => snapshot, subscribeOffline: () => () => {} };
    throw new Error(`Unexpected dependency: ${name}`);
  };
  new Function('require', 'module', 'exports', source)(requireMock, module, module.exports);
  let screen;
  await act(async () => { screen = create(React.createElement(module.exports.default, { jobId: 'synthetic-job' })); });
  const rendered = JSON.stringify(screen.toJSON());
  assert.match(rendered, /Synchronization diagnostics/);
  assert.match(rendered, /saved-operation/);
  assert.match(rendered, /internet reachable null/);
  assert.match(rendered, /resume-worker-skipped-offline/);
  assert.match(rendered, /Earlier change fields/);
  assert.match(rendered, /in-progress/);
  assert.match(rendered, /Fields already matching server/);
  const copy = screen.root.findAll(node => node.type === 'Button' && node.props.accessibilityLabel === 'Copy synchronization diagnostics')[0];
  assert.ok(copy && !copy.props.disabled);
  await act(async () => copy.props.onPress());
  assert.deepEqual(JSON.parse(copied), snapshot);
  assert.doesNotMatch(copied, /actualWorkDone|completionNotes|base64|token/i);
  await act(async () => screen.unmount());
});
