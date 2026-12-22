// Money, number-to-words, totals and WhatsApp number helpers.
// All amounts are rounded to 2 decimals (paisa).

export const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;

const num = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

export function fmtNum(n) {
  return round2(num(n)).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function fmtPKR(n) {
  return 'PKR ' + fmtNum(n);
}

// ---------- Amount in words (Pakistani/Indian grouping: Lakh, Crore) ----------
const ONES = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten',
  'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

function twoDigits(n) {
  if (n < 20) return ONES[n];
  return TENS[Math.floor(n / 10)] + (n % 10 ? ' ' + ONES[n % 10] : '');
}

function threeDigits(n) {
  const h = Math.floor(n / 100);
  const r = n % 100;
  let out = '';
  if (h) out += ONES[h] + ' Hundred';
  if (r) out += (h ? ' ' : '') + twoDigits(r);
  return out;
}

function wholeToWords(n) {
  if (n === 0) return 'Zero';
  const parts = [];
  const crore = Math.floor(n / 10000000); n %= 10000000;
  const lakh = Math.floor(n / 100000); n %= 100000;
  const thousand = Math.floor(n / 1000); n %= 1000;
  if (crore) parts.push(threeDigits(crore) + ' Crore');
  if (lakh) parts.push(twoDigits(lakh) + ' Lakh');
  if (thousand) parts.push(twoDigits(thousand) + ' Thousand');
  if (n) parts.push(threeDigits(n));
  return parts.join(' ');
}

export function amountInWords(amount, currencyName = 'Rupees', subunit = 'Paisa') {
  const cents = Math.round(Math.abs(num(amount)) * 100);
  const rupees = Math.floor(cents / 100);
  const paisa = cents % 100;
  let text = `${wholeToWords(rupees)} ${currencyName}`;
  if (paisa) text += ` and ${twoDigits(paisa)} ${subunit}`;
  return text + ' Only';
}

// ---------- Line totals and quotation totals ----------
export function lineTotal(item) {
  return round2(num(item.qty) * num(item.unitPrice));
}

export function calcTotals(items, opts = {}) {
  const {
    discountType = 'fixed', discountValue = 0,
    taxType = 'percent', taxValue = 0,
    advance = 0,
  } = opts;

  const subtotal = round2(items.reduce((sum, it) => sum + lineTotal(it), 0));

  let discount = discountType === 'percent'
    ? (subtotal * num(discountValue)) / 100
    : num(discountValue);
  discount = round2(Math.min(Math.max(discount, 0), subtotal));

  const taxable = round2(subtotal - discount);
  let tax = taxType === 'percent'
    ? (taxable * num(taxValue)) / 100
    : num(taxValue);
  tax = round2(Math.max(tax, 0));

  const grandTotal = round2(taxable + tax);
  const adv = round2(Math.max(num(advance), 0));

  return {
    subtotal,
    discountAmount: discount,
    taxAmount: tax,
    grandTotal,
    advance: adv,
    remaining: round2(grandTotal - adv),
  };
}

// ---------- WhatsApp number (default country code +92 Pakistan) ----------
// Returns { ok, value } where value looks like +923001234567, or { ok: false, error }.
export function normalizeWhatsApp(raw) {
  const text = String(raw ?? '').trim();
  if (!text) return { ok: true, value: '' }; // optional field

  let s = text.replace(/[\s\-().]/g, '');
  const hasPlus = s.startsWith('+');
  s = s.replace(/^\+/, '');

  if (!/^\d+$/.test(s)) {
    return { ok: false, error: 'Use digits only, for example 03001234567 or +923001234567.' };
  }

  if (!hasPlus) {
    if (s.startsWith('00')) s = s.slice(2);
    else if (s.length === 11 && s.startsWith('0')) s = '92' + s.slice(1); // 03001234567
    else if (s.length === 10 && s.startsWith('3')) s = '92' + s;         // 3001234567
  }

  if (s.length < 10 || s.length > 15) {
    return { ok: false, error: 'This number length does not look right.' };
  }
  if (s.startsWith('92') && s.length !== 12) {
    return { ok: false, error: 'A Pakistan number needs 10 digits after +92.' };
  }
  return { ok: true, value: '+' + s };
}

// Digits only, for wa.me links (no + sign).
export function waDigits(value) {
  return String(value || '').replace(/\D/g, '');
}
