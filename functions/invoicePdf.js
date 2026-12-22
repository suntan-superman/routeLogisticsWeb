const { PDFDocument, StandardFonts, rgb } = require('pdf-lib');
const { HttpsError } = require('firebase-functions/v2/https');
const { getStorage } = require('firebase-admin/storage');
const { requireCapability } = require('./access');
const { authorizeInvoice } = require('./payments');
const { documentId, rateLimit } = require('./security');
const { publicSnapshot, assertCurrentInvoice } = require('./shared/invoiceV2');
const { fingerprint } = require('./shared/invoiceMath');
const { loadLogo } = require('./companyLogo');
const { pdfText, documentDate, rightText, documentFooters } = require('./shared/documentPresentation');

const dollars = cents => `$${(cents / 100).toFixed(2)}`;
const text = value => pdfText(String(value ?? '').replace(/[\r\n\t]+/g, ' ')).slice(0, 2000);
function wrap(value, font, size, width) {
  const words = text(value).split(/\s+/).flatMap(word => {
    const pieces = [], chars = [...word]; let part = '';
    for (const char of chars) { if (font.widthOfTextAtSize(part + char, size) > width && part) { pieces.push(part); part = ''; } part += char; }
    if (part) pieces.push(part); return pieces;
  }), lines = [];
  let current = '';
  for (const word of words) {
    if (!word) continue;
    if (font.widthOfTextAtSize(`${current} ${word}`.trim(), size) <= width) current = `${current} ${word}`.trim();
    else { if (current) lines.push(current); current = word; }
  }
  if (current) lines.push(current);
  return lines.length ? lines : [''];
}

function color(value, fallback) {
  const hex = /^#[0-9a-f]{6}$/i.test(value || '') ? value : fallback;
  return rgb(...[1, 3, 5].map(index => parseInt(hex.slice(index, index + 2), 16) / 255));
}
async function buildInvoicePdf(snapshot, { preview = false, photoProvider = null, logoProvider = loadLogo, paymentSummary = null } = {}) {
  if (!snapshot || snapshot.financialVersion !== 2 || snapshot.fingerprint !== fingerprint(Object.fromEntries(Object.entries(snapshot).filter(([key]) => key !== 'fingerprint')))) throw new HttpsError('failed-precondition', 'The issued invoice snapshot is invalid.');
  const pdf = await PDFDocument.create(), regular = await pdf.embedFont(StandardFonts.Helvetica), bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const green = color(snapshot.business.primaryColor, '#087c60'), dark = rgb(0.12, 0.19, 0.18), muted = color(snapshot.business.secondaryColor, '#54605e'), width = 612, height = 792;
  let page, y;
  const newPage = () => { page = pdf.addPage([width, height]); y = height - 48; };
  const line = (value, options = {}) => {
    const size = options.size || 10, font = options.bold ? bold : regular, maxWidth = options.width || 510;
    for (const part of wrap(value, font, size, maxWidth)) {
      if (y < 65) newPage();
      page.drawText(part, { x: options.x || 50, y, size, font, color: options.color || dark }); y -= size + (options.gap || 5);
    }
  };
  newPage();
  if (snapshot.business.logo) {
    try {
      const stored = snapshot.business.logoCompanyId && snapshot.business.logo.startsWith('rlCompanyLogos/')
        ? await logoProvider(snapshot.business.logo, snapshot.business.logoCompanyId) : null;
      const inline = /^data:image\/(png|jpeg);base64,/.test(snapshot.business.logo) ? snapshot.business.logo : '';
      const buffer = stored?.bytes || (inline ? Buffer.from(inline.split(',')[1], 'base64') : null);
      if (buffer && buffer.length <= 1024 * 1024) {
        const image = (stored?.contentType === 'image/png' || inline.startsWith('data:image/png')) ? await pdf.embedPng(Uint8Array.from(buffer)) : await pdf.embedJpg(Uint8Array.from(buffer));
        const scaled = image.scale(Math.min(110 / image.width, 55 / image.height));
        page.drawImage(image, { x: 450, y: height - 100, width: scaled.width, height: scaled.height });
      }
    } catch (error) {
      if (snapshot.business.logo.startsWith('rlCompanyLogos/')) throw new HttpsError('failed-precondition', 'The stored company logo could not be embedded in this invoice.', { cause: error.code || 'image-error' });
      // Legacy inline logos may be malformed; preserve access to older invoices.
    }
  }
  line(snapshot.business.name || 'Service provider', { size: 20, bold: true, color: green, width: 380 });
  for (const value of [snapshot.business.address, snapshot.business.phone, snapshot.business.email, snapshot.business.website]) if (value) line(value, { size: 9, color: muted });
  y -= 16;
  line(preview ? 'INVOICE PREVIEW — NOT ISSUED' : 'INVOICE', { size: 18, bold: true, color: green });
  line(`Number: ${snapshot.invoiceNumber || 'Assigned when issued'}`);
  if (snapshot.sourceEstimate?.number && Number.isInteger(snapshot.sourceEstimate.version)) line(`Based on estimate ${snapshot.sourceEstimate.number} · Version ${snapshot.sourceEstimate.version}`);
  line(`${preview ? 'Proposed issue date' : 'Issued'}: ${documentDate(snapshot.issueDate)}    Due: ${documentDate(snapshot.dueDate)}`);
  y -= 12;
  line('BILL TO', { bold: true, color: green });
  line(snapshot.customer.name);
  if (snapshot.customer.billingAddress) line(snapshot.customer.billingAddress);
  if (snapshot.customer.email) line(snapshot.customer.email);
  if (snapshot.propertyAddress) { y -= 8; line('SERVICE PROPERTY', { bold: true, color: green }); line(snapshot.propertyAddress); }
  if (snapshot.serviceSummary) { y -= 8; line('SERVICE SUMMARY', { bold: true, color: green }); line(snapshot.serviceSummary); }
  y -= 18;
  const itemHeader = () => {
    if (y < 85) newPage();
    page.drawText('SERVICE', { x: 50, y, size: 8, font: bold, color: muted });
    rightText(page, 'QTY', 410, y, bold, 8, muted);
    rightText(page, 'RATE', 478, y, bold, 8, muted);
    rightText(page, 'AMOUNT', 562, y, bold, 8, muted);
    y -= 18;
  };
  itemHeader();
  for (const item of snapshot.lineItems) {
    const parts = wrap(item.description, regular, 10, 310);
    if (y < 85) { newPage(); itemHeader(); }
    rightText(page, String(item.quantity), 410, y, regular, 9, muted);
    rightText(page, dollars(item.unitPriceCents), 478, y, regular, 9, muted);
    rightText(page, dollars(item.amountCents), 562, y, bold, 10, dark);
    for (const part of parts) {
      if (y < 65) { newPage(); itemHeader(); }
      page.drawText(part, { x: 50, y, size: 10, font: regular, color: dark }); y -= 15;
    }
    if (item.discountCents) { if (y < 65) { newPage(); itemHeader(); } line(`Discount included: ${dollars(item.discountCents)}`, { size: 8, color: muted, width: 310 }); }
    y -= 5;
  }
  y -= 12;
  const amountLine = (label, amount, { prominent = false } = {}) => {
    if (y < 75) newPage();
    const size = prominent ? 14 : 10, selected = prominent ? bold : regular, ink = prominent ? green : dark;
    page.drawText(text(label), { x: 350, y, size, font: selected, color: ink });
    rightText(page, amount, 562, y, selected, size, ink); y -= size + (prominent ? 12 : 8);
  };
  if (snapshot.discountCents) { amountLine('Services', dollars(snapshot.grossSubtotalCents)); amountLine('Discounts', `-${dollars(snapshot.discountCents)}`); }
  amountLine('Subtotal', dollars(snapshot.subtotalCents));
  amountLine(`Tax (${snapshot.taxRate}%)`, dollars(snapshot.taxCents));
  amountLine('Total', dollars(snapshot.totalCents), { prominent: true });
  if (!preview && paymentSummary && Number.isSafeInteger(paymentSummary.paidCents) && Number.isSafeInteger(paymentSummary.creditCents)
    && Number.isSafeInteger(paymentSummary.balanceCents) && paymentSummary.paidCents >= 0 && paymentSummary.creditCents >= 0
    && paymentSummary.balanceCents >= 0 && paymentSummary.paidCents + paymentSummary.creditCents + paymentSummary.balanceCents === snapshot.totalCents) {
    y -= 8;
    amountLine('Applied payments', `-${dollars(paymentSummary.paidCents)}`);
    if (paymentSummary.creditCents) amountLine('Applied credits', `-${dollars(paymentSummary.creditCents)}`);
    amountLine('Balance due', dollars(paymentSummary.balanceCents), { prominent: true });
  }
  if (snapshot.paymentTerms) { y -= 10; line('PAYMENT TERMS', { bold: true, color: green }); line(snapshot.paymentTerms); }
  if (photoProvider) for (const photo of snapshot.approvedPhotos || []) {
    const bytes = await photoProvider(photo.storagePath);
    if (!bytes) continue;
    let image;
    try { image = bytes[0] === 0xff ? await pdf.embedJpg(bytes) : await pdf.embedPng(bytes); } catch { continue; }
    newPage(); line('APPROVED SERVICE PHOTO', { size: 14, bold: true, color: green });
    if (photo.caption) line(photo.caption);
    const scaled = image.scale(Math.min(500 / image.width, 620 / image.height));
    page.drawImage(image, { x: 50, y: Math.max(65, y - scaled.height), width: scaled.width, height: scaled.height });
  }
  documentFooters(pdf, { name: snapshot.business.name, number: snapshot.invoiceNumber, font: regular, color: muted, left: 50, right: 562 });
  return Buffer.from(await pdf.save());
}

async function approvedPhotoBytes(path) {
  if (typeof path !== 'string' || !path.startsWith('rlJobPhotos/')) return null;
  const file = getStorage().bucket().file(path), [metadata] = await file.getMetadata();
  if (!['image/jpeg', 'image/png'].includes(metadata.contentType) || Number(metadata.size) > 2 * 1024 * 1024) return null;
  const [bytes] = await file.download(); return bytes.length <= 2 * 1024 * 1024 ? bytes : null;
}

function invoicePdfHandler(db) {
  return async request => {
    if (!request.auth) throw new HttpsError('unauthenticated', 'Sign in to view the invoice.');
    const id = documentId(request.data?.invoiceId, 'invoice'), row = await db.doc(`invoices/${id}`).get();
    if (!row.exists) throw new HttpsError('not-found', 'Invoice not found.');
    assertCurrentInvoice(row.data());
    const preview = request.data?.preview === true;
    if (preview) await requireCapability(db, request, 'invoices.manage', row.data());
    else await authorizeInvoice(db, request, row.data());
    await rateLimit(db, 'invoice-pdf', request.auth.uid, 30);
    if (!preview && !row.get('issuedSnapshot')) throw new HttpsError('failed-precondition', 'Invoice has not been issued.');
    const company = preview && row.get('companyId') ? await db.doc(`companies/${row.get('companyId')}`).get() : null;
    const snapshot = preview ? publicSnapshot(row.data(), company?.data() || {}) : row.get('issuedSnapshot');
    const bytes = await buildInvoicePdf(snapshot, { preview, photoProvider: approvedPhotoBytes, paymentSummary: preview ? null : { paidCents: row.get('paidCents') || 0, creditCents: row.get('creditCents') || 0, balanceCents: row.get('balanceCents') } });
    if (bytes.length > 8 * 1024 * 1024) throw new HttpsError('resource-exhausted', 'Invoice PDF is too large.');
    return { fileName: `${snapshot.invoiceNumber || 'draft-invoice'}.pdf`, base64: bytes.toString('base64'), contentType: 'application/pdf' };
  };
}

module.exports = { buildInvoicePdf, invoicePdfHandler, approvedPhotoBytes };
