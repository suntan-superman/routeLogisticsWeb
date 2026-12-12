const { rgb } = require('pdf-lib');

// Standard Helvetica uses WinAnsi. Keep its supported em dash while replacing
// characters that would make a customer document fail to render.
function pdfText(value, { multiline = false } = {}) {
  const normalized = String(value ?? '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
  return normalized.replace(multiline ? /[^\x20-\x7e\u2014\n]/g : /[^\x20-\x7e\u2014]/g, '?');
}

function documentDate(value, timeZone = 'America/Los_Angeles') {
  if (!value) return '';
  const day = /^\d{4}-\d{2}-\d{2}$/.test(String(value));
  const date = new Date(day ? `${value}T12:00:00Z` : value);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeZone: day ? 'UTC' : timeZone }).format(date);
}

function rightText(page, value, right, y, font, size, color) {
  const printable = pdfText(value);
  page.drawText(printable, { x: right - font.widthOfTextAtSize(printable, size), y, font, size, color });
}

function documentFooters(pdf, { name, number, font, color = rgb(.3, .37, .35), left = 48, right = 564 }) {
  pdf.getPages().forEach((page, index) => {
    const pageLabel = `Page ${index + 1} of ${pdf.getPageCount()}`;
    const available = right - left - font.widthOfTextAtSize(pageLabel, 8) - 20;
    let companyLabel = pdfText(`${name || 'Service provider'}${number ? ` - ${number}` : ''}`);
    while (companyLabel.length && font.widthOfTextAtSize(companyLabel, 8) > available) companyLabel = companyLabel.slice(0, -1);
    page.drawLine({ start: { x: left, y: 43 }, end: { x: right, y: 43 }, thickness: .6, color });
    page.drawText(companyLabel, { x: left, y: 28, font, size: 8, color });
    rightText(page, pageLabel, right, 28, font, 8, color);
  });
}

module.exports = { pdfText, documentDate, rightText, documentFooters };
