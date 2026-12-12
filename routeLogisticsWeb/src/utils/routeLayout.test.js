import test from 'node:test';
import assert from 'node:assert/strict';
import { clampMapHeight, mapHeightBounds, readRouteLayout, routeLayoutKey } from './routeLayout.js';

test('daily route layout is scoped to user and company', () => {
  const aliceAcme = routeLayoutKey('alice', 'acme');
  const bobAcme = routeLayoutKey('bob', 'acme');
  const aliceBls = routeLayoutKey('alice', 'bls');
  assert.notEqual(aliceAcme, bobAcme);
  assert.notEqual(aliceAcme, aliceBls);
  assert.equal(routeLayoutKey('', 'acme'), null);
  const storage = { getItem: key => key === aliceAcme ? JSON.stringify({ listExpanded: false, mapHeight: 640 }) : null };
  assert.deepEqual(readRouteLayout(storage, aliceAcme, 900), { listExpanded: false, mapHeight: 640 });
  assert.deepEqual(readRouteLayout(storage, bobAcme, 900), { listExpanded: true, mapHeight: 450 });
});

test('saved dimensions and invalid preferences are constrained to the viewport', () => {
  const storage = { getItem: () => JSON.stringify({ listExpanded: 'false', mapHeight: 99999 }) };
  assert.deepEqual(readRouteLayout(storage, 'layout', 600), { listExpanded: true, mapHeight: 510 });
  assert.equal(clampMapHeight(80, 600), 280);
  assert.deepEqual(mapHeightBounds(320), { min: 280, max: 280 });
  assert.deepEqual(readRouteLayout({ getItem: () => '{bad json' }, 'layout', 900), { listExpanded: true, mapHeight: 450 });
});
