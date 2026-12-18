import test from 'node:test';
import assert from 'node:assert/strict';
import { draftTotalPreview } from './estimateDraft.js';

test('estimate preview uses the issued-document rounding rules for quantities, discounts and tax', () => {
  const preview = draftTotalPreview({
    lineItems: [
      { description: 'Labor', quantity: '1.005', unitPrice: '10.05', discount: '0.05' },
      { description: 'Materials', quantity: '2', unitPrice: '3.25', discount: '0' }
    ],
    taxRate: '7.25'
  });
  assert.deepEqual(preview, {
    grossSubtotalCents: 1660,
    discountCents: 5,
    subtotalCents: 1655,
    taxCents: 120,
    totalCents: 1775
  });
});
