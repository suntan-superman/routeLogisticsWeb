const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createRequire } = require('node:module');

const web = createRequire(path.resolve(__dirname, '../routeLogisticsWeb/package.json'));
const { transformSync } = web('esbuild');
const source = fs.readFileSync(path.resolve(__dirname, '../routeLogisticsWeb/src/utils/gridSort.js'), 'utf8');
const moduleValue = { exports: {} };
new Function('module', 'exports', transformSync(source, { format: 'cjs' }).code)(moduleValue, moduleValue.exports);
const { compareGridRows, defaultGridDirection } = moduleValue.exports;

test('shared grid sorting orders money numerically and leaves missing document numbers last', () => {
  const rows = [{ id: 'a', amount: 9, number: '20261212-I002' }, { id: 'b', amount: 120, number: '20261212-I010' }, { id: 'c', amount: 25, number: '' }];
  const by = (key, direction) => [...rows].sort((a, b) => compareGridRows(a, b, key, direction, (row, field) => row[field])).map(row => row.id);
  assert.deepEqual(by('amount', 'desc'), ['b', 'c', 'a']);
  assert.deepEqual(by('amount', 'asc'), ['a', 'c', 'b']);
  assert.deepEqual(by('number', 'asc'), ['a', 'b', 'c']);
  assert.deepEqual(by('number', 'desc'), ['b', 'a', 'c']);
  assert.equal(defaultGridDirection('createdAt'), 'desc');
  assert.equal(defaultGridDirection('customer'), 'asc');
});
