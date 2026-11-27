const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createRequire } = require('node:module');
const { pathToFileURL } = require('node:url');
const mobile = createRequire(path.resolve(__dirname, '../routeLogisticsMobile/package.json'));
const web = createRequire(path.resolve(__dirname, '../routeLogisticsWeb/package.json'));
const React = mobile('react');
const { create, act } = mobile('react-test-renderer');
const { transformSync } = web('esbuild');
global.IS_REACT_ACT_ENVIRONMENT = true;

test('the session warning can renew an idle session and automatic sign-out occurs after three hours', async () => {
  const originalNow = Date.now;
  const originalWindow = global.window, originalDocument = global.document, originalStorage = global.localStorage;
  const idle = await import(pathToFileURL(path.resolve(__dirname, '../routeLogisticsWeb/src/utils/sessionInactivity.js')).href);
  const listeners = new Map(), stored = new Map();
  let now = 1_000_000, interval, signOuts = 0, tree;
  Date.now = () => now;
  global.window = {
    addEventListener: (event, fn) => listeners.set(event, fn),
    removeEventListener: event => listeners.delete(event),
    setInterval: fn => { interval = fn; return 1; }, clearInterval: () => {},
  };
  global.document = { addEventListener: () => {}, removeEventListener: () => {} };
  global.localStorage = { setItem: (key, value) => stored.set(key, value), removeItem: key => stored.delete(key) };
  const auth = { currentUser: { uid: 'technician-one' } };
  const portalAuth = { currentUser: null };
  const mock = name => {
    if (name === 'react') return React;
    if (name === 'firebase/auth') return { onAuthStateChanged: (_auth, callback) => { callback(null); return () => {}; }, signOut: async () => {} };
    if (name === 'react-router-dom') return { useLocation: () => ({ pathname: '/jobs' }) };
    if (name === '@heroicons/react/24/outline') return { ClockIcon: () => null };
    if (name.endsWith('/contexts/AuthContext')) return { useAuth: () => ({ currentUser: auth.currentUser, logout: async () => { signOuts++; auth.currentUser = null; } }) };
    if (name.endsWith('/services/firebase')) return { auth };
    if (name.endsWith('/services/portal')) return { portalAuth };
    if (name.endsWith('/hooks/useUnsavedChanges')) return { useHasUnsavedChanges: () => true };
    if (name.endsWith('/utils/sessionInactivity')) return idle;
    throw Error(`Unexpected dependency: ${name}`);
  };
  try {
    const file = path.resolve(__dirname, '../routeLogisticsWeb/src/components/InactivityGuard.jsx');
    const module = { exports: {} };
    const { code } = transformSync(fs.readFileSync(file, 'utf8'), { loader: 'jsx', format: 'cjs' });
    new Function('React', 'require', 'module', 'exports', code)(React, mock, module, module.exports);
    await act(async () => { tree = create(React.createElement(module.exports.default)); });
    assert.equal(tree.root.findAll(node => node.props.role === 'alertdialog').length, 0);
    now += idle.INACTIVITY_TIMEOUT_MS - idle.INACTIVITY_WARNING_MS;
    await act(async () => { interval(); });
    assert.equal(tree.root.findAll(node => node.props.role === 'alertdialog').length, 1);
    assert.match(JSON.stringify(tree.toJSON()), /You have unsaved changes/);
    const stay = tree.root.findAllByType('button').find(button => button.children.includes('Stay signed in'));
    await act(async () => { stay.props.onClick(); });
    assert.equal(tree.root.findAll(node => node.props.role === 'alertdialog').length, 0);
    now += idle.INACTIVITY_WARNING_MS;
    await act(async () => { interval(); });
    assert.equal(signOuts, 0);
    now += idle.INACTIVITY_TIMEOUT_MS - idle.INACTIVITY_WARNING_MS;
    await act(async () => { interval(); });
    assert.equal(signOuts, 1);
  } finally {
    if (tree) await act(async () => { tree.unmount(); });
    Date.now = originalNow;
    global.window = originalWindow;
    global.document = originalDocument;
    global.localStorage = originalStorage;
  }
});
