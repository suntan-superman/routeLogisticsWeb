import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const mobileRequire = createRequire(new URL('../../../routeLogisticsMobile/package.json', import.meta.url));
const React = mobileRequire('react');
const { create, act } = mobileRequire('react-test-renderer');
const { transformSync } = require('esbuild');
const source = new URL('../hooks/useMapWorkspace.js', import.meta.url);
const { code } = transformSync(fs.readFileSync(source, 'utf8'), { format: 'cjs' });
const module = { exports: {} };
new Function('require', 'module', 'exports', code)((name) => name === 'react' ? React : { clampMapHeight: (value, viewport) => Math.max(250, Math.min(Number(value) || 450, viewport - 100)) }, module, module.exports);
const { useMapWorkspace } = module.exports;

test('dispatch map height and list state survive remount and remain scoped to user and tenant', async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  const saved = new Map();
  const previousStorage = globalThis.localStorage;
  const previousHeight = globalThis.innerHeight;
  globalThis.innerHeight = 900;
  globalThis.localStorage = { getItem: key => saved.get(key) || null, setItem: (key, value) => saved.set(key, value) };
  let layout;
  function Harness({ user = 'user-a', company = 'company-a' }) { layout = useMapWorkspace('dispatch', user, company); return null; }
  let tree;
  try {
    await act(async () => { tree = create(React.createElement(Harness)); });
    await act(async () => { layout.resize(650); layout.toggleList(); });
    assert.equal(layout.height, 650);
    assert.equal(layout.listOpen, false);
    await act(async () => tree.unmount());
    await act(async () => { tree = create(React.createElement(Harness)); });
    assert.equal(layout.height, 650);
    assert.equal(layout.listOpen, false);
    await act(async () => tree.update(React.createElement(Harness, { company: 'company-b' })));
    assert.equal(layout.height, 450);
    assert.equal(layout.listOpen, true);
    await act(async () => { layout.reset(); tree.unmount(); });
  } finally {
    if (tree) await act(async () => tree.unmount());
    globalThis.localStorage = previousStorage;
    globalThis.innerHeight = previousHeight;
  }
});
