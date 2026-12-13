const { test } = require('node:test');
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

const source = fs.readFileSync(path.resolve(__dirname, '../routeLogisticsWeb/src/hooks/useScopedScreenPreferences.js'), 'utf8');
const moduleValue = { exports: {} };
new Function('require', 'module', 'exports', transformSync(source, { format: 'cjs' }).code)(name => name === 'react' ? React : null, moduleValue, moduleValue.exports);
const { useScopedScreenPreferences } = moduleValue.exports;

test('screen preferences survive remount, remain separate by screen and tenant, validate saved values, and reset', async () => {
  const values = new Map();
  global.window = { localStorage: {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: key => values.delete(key),
  } };
  const defaults = { status: 'all' };
  const validate = { status: value => ['all', 'completed'].includes(value) };
  let current, update, reset, tree;
  function Probe({ scope, screen }) {
    [current, update, reset] = useScopedScreenPreferences(scope, screen, defaults, validate);
    return null;
  }
  try {
    await act(async () => { tree = create(React.createElement(Probe, { scope: 'user-a:company-a', screen: 'dispatch' })); });
    await act(async () => update({ status: 'completed' }));
    await act(async () => tree.unmount());
    await act(async () => { tree = create(React.createElement(Probe, { scope: 'user-a:company-a', screen: 'dispatch' })); });
    assert.equal(current.status, 'completed');
    await act(async () => tree.update(React.createElement(Probe, { scope: 'user-a:company-a', screen: 'jobs' })));
    assert.equal(current.status, 'all');
    await act(async () => tree.update(React.createElement(Probe, { scope: 'user-b:company-a', screen: 'dispatch' })));
    assert.equal(current.status, 'all');
    await act(async () => tree.update(React.createElement(Probe, { scope: 'user-a:company-b', screen: 'dispatch' })));
    assert.equal(current.status, 'all');
    await act(async () => tree.update(React.createElement(Probe, { scope: 'user-a:company-a', screen: 'dispatch' })));
    assert.equal(current.status, 'completed');
    await act(async () => reset());
    assert.equal(current.status, 'all');
    values.set('rl-screen-v1:user-a:company-a:dispatch', JSON.stringify({ status: 'invalid' }));
    await act(async () => tree.unmount());
    await act(async () => { tree = create(React.createElement(Probe, { scope: 'user-a:company-a', screen: 'dispatch' })); });
    assert.equal(current.status, 'all');
  } finally {
    if (tree) await act(async () => tree.unmount());
    delete global.window;
  }
});
