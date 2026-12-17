import test from 'node:test';
import assert from 'node:assert/strict';
import { formatDuration, formatCustomerPrice, formatServiceAddress } from './presentation.js';

test('duration presents stored hours with natural units', () => {
  assert.equal(formatDuration(0.5), '30 minutes');
  assert.equal(formatDuration(1), '1 hour');
  assert.equal(formatDuration(1.5), '1 hour 30 minutes');
  assert.equal(formatDuration(2), '2 hours');
  assert.equal(formatDuration(undefined), 'Not specified');
});

test('customer price distinguishes missing data from a legitimate zero', () => {
  assert.equal(formatCustomerPrice(undefined), 'Price unavailable');
  assert.equal(formatCustomerPrice(0), '$0.00');
  assert.equal(formatCustomerPrice(75), '$75.00');
});

test('address display does not append an existing ZIP or locality', () => {
  assert.equal(formatServiceAddress({ address: '8400 Rosedale Highway, Bakersfield, CA 93312-2151, USA', city: 'Bakersfield', state: 'CA', zipCode: '93312' }), '8400 Rosedale Highway, Bakersfield, CA 93312-2151, USA');
  assert.equal(formatServiceAddress({ address: '8400 Rosedale Highway', city: 'Bakersfield', state: 'CA', zipCode: '93312' }), '8400 Rosedale Highway, Bakersfield, CA 93312');
});
