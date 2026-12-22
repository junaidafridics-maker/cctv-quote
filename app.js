// CCTV Quotation - GitHub Pages version (mobile first, data stored on this phone).
import { db, newId } from './db.js';
import { SEED_PRODUCTS, SEED_OTHER_LINES, SEED_INSTALLATION } from './seed.js';
import {
  fmtPKR, fmtNum, amountInWords, calcTotals, lineTotal,
  normalizeWhatsApp, waDigits, round2,
} from './money.js';

const HTML2PDF_URL = 'https://cdnjs.cloudflare.com/ajax/libs/html2pdf.js/0.10.2/html2pdf.bundle.min.js';
const BRANDS = ['Dahua Technology', 'Hikvision', 'Other'];
const CATEGORIES = [
  'Bullet Camera', 'Dome Camera', 'Turret Camera', 'PTZ Camera', 'Fisheye Camera', 'IP Camera',
  'Analog Camera', 'Wireless Camera', 'ANPR / LPR Camera', 'Thermal Camera', 'NVR', 'DVR', 'XVR',
  'POE Switch', 'Network Switch', 'Hard Disk', 'LED Monitor', 'Fiber Optic Equipment', 'Power Supply',
  'CCTV Accessories', 'Installation Materials', 'Rack and Cabinet', 'UPS and Battery', 'Other',
];
const STATUSES = ['draft', 'pending', 'sent', 'approved', 'rejected', 'completed'];
const DEFAULT_SETTINGS = {
  companyName: '', companyAddress: '', companyPhone: '', companyWhatsapp: '', companyEmail: '', companyWebsite: '',
  logo: '', logoPosition: 'left',
  quotationTitle: 'CCTV Quotation', quotationSubtitle: '', quotationPrefix: 'CQ', nextNumber: 1,
  defaultValidity: 15, defaultTaxPercent: 0, defaultDiscountPercent: 0,
  terms: '', footerText: '', signatureLabels: 'Prepared By, Checked By, Authorized Signature',
  showCustomerWhatsapp: true, showCustomerEmail: true, showSpecs: true,
  seeded: false, pinHash: '', pinSalt: '',
};

// ---------- Small helpers ----------
const app = document.getElementById('app');
const $ = (sel, root = document) => root.querySelector(sel);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[c]));
const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const todayISO = () => new Date().toISOString().slice(0, 10);
const addDays = (iso, n) => {
  const d = new Date(iso + 'T00:00:00');
  d.setDate(d.getDate() + num(n));
  return d.toISOString().slice(0, 10);
};
const fmtDate = (iso) => (iso
  ? new Date(iso + 'T00:00:00').toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
  : '');
const STATUS_CLASS = {
  draft: 'secondary', pending: 'warning', sent: 'info', approved: 'success',
  rejected: 'danger', completed: 'primary',
};

let settings = null;
let unlocked = sessionStorage.getItem('unlocked') === '1';

function toast(message, isError = false) {
  const el = document.createElement('div');
  el.className = `toast align-items-center text-bg-${isError ? 'danger' : 'dark'} border-0 show mb-2`;
  el.setAttribute('role', 'alert');
  el.innerHTML = `<div class="d-flex"><div class="toast-body">${esc(message)}</div></div>`;
  document.getElementById('toasts').appendChild(el);
  setTimeout(() => el.remove(), 3800);
}

function sheet(title, html) {
  const wrap = document.createElement('div');
  wrap.className = 'sheet-backdrop';
  wrap.innerHTML = `<div class="sheet">
      <div class="sheet-head"><strong>${esc(title)}</strong><button class="btn-x" type="button" aria-label="Close">&times;</button></div>
      <div class="sheet-body">${html}</div></div>`;
  const close = () => wrap.remove();
  wrap.addEventListener('click', (e) => { if (e.target === wrap || e.target.closest('.btn-x')) close(); });
  document.body.appendChild(wrap);
  return { body: wrap.querySelector('.sheet-body'), close };
}

function download(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

function loadScript(src) {
  return new Promise((resolve, reject) => {
    if (window.html2pdf) return resolve();
    const s = document.createElement('script');
    s.src = src;
    s.onload = resolve;
    s.onerror = () => reject(new Error('Could not load the PDF tool. Check your internet connection.'));
    document.head.appendChild(s);
  });
}

async function getSettings() {
  if (!settings) {
    const saved = await db.get('settings', 'main');
    settings = { ...DEFAULT_SETTINGS, ...(saved || {}) };
  }
  return settings;
}

async function saveSettings(patch) {
  settings = { ...(await getSettings()), ...patch };
  await db.put('settings', { ...settings, id: 'main' });
  return settings;
}

// ---------- Password lock (device lock, PBKDF2-SHA256) ----------
function randomHex(bytes = 16) {
  return [...crypto.getRandomValues(new Uint8Array(bytes))].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function hashPassword(password, saltHex) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  const salt = Uint8Array.from(saltHex.match(/../g).map((h) => parseInt(h, 16)));
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations: 150000, hash: 'SHA-256' }, key, 256);
  return [...new Uint8Array(bits)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function renderAuth(message = '') {
  const s = await getSettings();
  const isNew = !s.pinHash;
  app.innerHTML = `
    <div class="auth-wrap">
      <div class="card-app auth-card">
        <div class="login-logo"><i class="bi bi-camera-video-fill"></i></div>
        <h1 class="h5 text-center fw-bold text-navy">${isNew ? 'Create app password' : 'Unlock CCTV Quotation'}</h1>
        <p class="text-muted small text-center">${isNew
          ? 'This password locks the app on this phone. Use at least 6 characters.'
          : 'Enter your password to continue.'}</p>
        <form id="authForm" novalidate>
          <label class="form-label" for="pw">Password</label>
          <input type="password" id="pw" class="form-control mb-2" autocomplete="${isNew ? 'new-password' : 'current-password'}">
          ${isNew ? `
          <label class="form-label" for="pw2">Confirm password</label>
          <input type="password" id="pw2" class="form-control mb-2" autocomplete="new-password">` : ''}
          <div id="authErr" class="text-danger small mb-2">${esc(message)}</div>
          <button class="btn btn-navy w-100" type="submit">${isNew ? 'Create password' : 'Unlock'}</button>
        </form>
        ${isNew ? '' : '<button id="forgotBtn" class="btn btn-link w-100 small mt-2" type="button">Forgot password?</button>'}
      </div>
    </div>`;

  $('#authForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const pw = $('#pw').value;
    const err = (m) => { $('#authErr').textContent = m; };
    if (isNew) {
      if (pw.length < 6) return err('Use at least 6 characters.');
      if (pw !== $('#pw2').value) return err('The two passwords do not match.');
      const salt = randomHex();
      await saveSettings({ pinSalt: salt, pinHash: await hashPassword(pw, salt) });
    } else {
      if ((await hashPassword(pw, s.pinSalt)) !== s.pinHash) return err('Wrong password. Try again.');
    }
    unlocked = true;
    sessionStorage.setItem('unlocked', '1');
    route();
  });

  $('#forgotBtn')?.addEventListener('click', async () => {
    if (!confirm('Resetting erases ALL quotations, customers and products on this phone. Continue?')) return;
    if (!confirm('Last check: this cannot be undone unless you have a backup file. Erase everything?')) return;
    await eraseAll();
    location.reload();
  });
}

async function eraseAll() {
  for (const store of ['products', 'customers', 'quotations', 'settings']) await db.clear(store);
  settings = null;
  sessionStorage.removeItem('unlocked');
}

// ---------- Starter catalogue from the Excel file ----------
function seedProduct(p) {
  return {
    id: newId('p'), name: p.name, brand: '', category: '', model: '', unit: p.unit,
    sellingPrice: null, purchasePrice: null, status: 'needs_review', description: '',
    warranty: '', specs: {}, priceHistory: [],
    source: 'Excel: army stadium quatation.xlsx', excelGroup: p.group, excelQty: p.qty,
  };
}

function seedOther(name, group = 'Other') {
  return {
    id: newId('p'), name, brand: '', category: '', model: '', unit: 'Lot',
    sellingPrice: null, purchasePrice: null, status: 'needs_review', description: '',
    warranty: '', specs: {}, priceHistory: [],
    source: 'Excel: army stadium quatation.xlsx', excelGroup: group, excelQty: null,
  };
}

async function loadStarterList() {
  const existing = new Set((await db.getAll('products')).map((p) => p.name.trim().toLowerCase()));
  const toAdd = [
    ...SEED_PRODUCTS.map(seedProduct),
    ...SEED_OTHER_LINES.map((n) => seedOther(n, 'Note from Excel')),
    ...SEED_INSTALLATION.map((n) => seedOther(n, 'Installation from Excel')),
  ].filter((p) => !existing.has(p.name.trim().toLowerCase()));
  if (toAdd.length) await db.putMany('products', toAdd);
  return toAdd.length;
}

async function seedIfNeeded() {
  const s = await getSettings();
  if (s.seeded) return;
  if ((await db.getAll('products')).length === 0) await loadStarterList();
  await saveSettings({ seeded: true });
}

// ---------- Routing ----------
const NAV_TAB = { dashboard: 'dashboard', quotes: 'quotes', quote: 'new', customers: 'customers', customer: 'customers' };

function highlightNav(name) {
  const tab = NAV_TAB[name] || 'more';
  document.querySelectorAll('#bottomNav a').forEach((a) => a.classList.toggle('active', a.dataset.tab === tab));
}

const routes = {
  dashboard: renderDashboard,
  quotes: renderQuotes,
  quote: renderQuoteEditor,
  customers: renderCustomers,
  customer: renderCustomerForm,
  products: renderProducts,
  product: renderProductForm,
  more: renderMore,
  settings: renderSettings,
  backup: renderBackup,
};

async function route() {
  // Remove handlers left behind by the previous page
  if (window.__pageCleanup) { window.__pageCleanup(); window.__pageCleanup = null; }
  app.onclick = null;

  const bottomNav = document.getElementById('bottomNav');
  const lockBtn = document.getElementById('lockBtn');
  bottomNav.classList.toggle('d-none', !unlocked);
  lockBtn.classList.toggle('d-none', !unlocked);
  if (!unlocked) return renderAuth();

  const [path, query] = (location.hash || '#dashboard').slice(1).split('?');
  const [name = 'dashboard', id] = path.split('/');
  const params = new URLSearchParams(query || '');
  highlightNav(name);
  window.scrollTo(0, 0);
  try {
    await (routes[name] || renderDashboard)(id, params);
  } catch (err) {
    console.error(err);
    toast(err.message || 'Something went wrong.', true);
  }
}

// ---------- Dashboard ----------
async function renderDashboard() {
  const quotes = await db.getAll('quotations');
  const customers = await db.getAll('customers');
  const products = await db.getAll('products');
  const s = await getSettings();
  const month = todayISO().slice(0, 7);
  const monthTotal = quotes.filter((q) => (q.quoteDate || '').startsWith(month)).reduce((a, q) => a + num(q.grandTotal), 0);
  const recent = [...quotes].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 5);
  const counts = STATUSES.map((st) => ({ st, n: quotes.filter((q) => q.status === st).length }));

  app.innerHTML = `
    <h1 class="page-title">Dashboard</h1>
    <p class="page-sub">${esc(s.companyName || 'Set your company name in Settings')}</p>

    <div class="row g-2 mb-1">
      <div class="col-6"><div class="card-app stat-card"><div class="stat-icon"><i class="bi bi-file-earmark-text"></i></div><div><div class="stat-value">${quotes.length}</div><div class="stat-label">Quotations</div></div></div></div>
      <div class="col-6"><div class="card-app stat-card"><div class="stat-icon"><i class="bi bi-people"></i></div><div><div class="stat-value">${customers.length}</div><div class="stat-label">Customers</div></div></div></div>
      <div class="col-6"><div class="card-app stat-card"><div class="stat-icon"><i class="bi bi-camera-video"></i></div><div><div class="stat-value">${products.length}</div><div class="stat-label">Catalogue items</div></div></div></div>
      <div class="col-6"><div class="card-app stat-card"><div class="stat-icon"><i class="bi bi-currency-rupee"></i></div><div><div class="stat-value">${esc(fmtNum(monthTotal))}</div><div class="stat-label">This month (PKR)</div></div></div></div>
    </div>

    <div class="card-app">
      <h2 class="h6 fw-bold text-navy mb-2">Quick actions</h2>
      <a class="btn btn-primary w-100 mb-2" href="#quote/new"><i class="bi bi-plus-lg"></i> New Quotation</a>
      <a class="btn btn-outline-primary w-100" href="#customers"><i class="bi bi-person-plus"></i> Customers</a>
    </div>

    <div class="card-app">
      <h2 class="h6 fw-bold text-navy mb-2">Quotations by status</h2>
      ${counts.map(({ st, n }) => `
        <div class="list-row"><span class="text-capitalize">${st}</span><span class="badge text-bg-${STATUS_CLASS[st]}">${n}</span></div>`).join('')}
    </div>

    <div class="card-app">
      <h2 class="h6 fw-bold text-navy mb-2">Recent quotations</h2>
      ${recent.length ? recent.map((q) => `
        <a class="list-row text-decoration-none text-reset" href="#quote/${q.id}">
          <div><div class="fw-semibold">${esc(q.number)} · ${esc(q.customer?.name)}</div><div class="small text-muted">${fmtDate(q.quoteDate)}</div></div>
          <div class="text-end fw-semibold small">${esc(fmtPKR(q.grandTotal))}</div>
        </a>`).join('') : '<p class="text-muted small mb-0">No quotations yet.</p>'}
    </div>`;
}

// ---------- Quotations list ----------
function quoteCard(q) {
  return `
    <a class="card-app d-block text-decoration-none text-reset" href="#quote/${q.id}">
      <div class="d-flex justify-content-between align-items-start gap-2">
        <div>
          <div class="fw-bold text-navy">${esc(q.number)}</div>
          <div class="fw-semibold">${esc(q.customer?.name)}</div>
          <div class="small text-muted">${esc(q.customer?.project || '')} · ${fmtDate(q.quoteDate)}</div>
        </div>
        <span class="badge text-bg-${STATUS_CLASS[q.status] || 'secondary'} text-capitalize">${esc(q.status)}</span>
      </div>
      <div class="text-end fw-bold mt-2">${esc(fmtPKR(q.grandTotal))}</div>
    </a>`;
}

async function renderQuotes() {
  const quotes = (await db.getAll('quotations')).sort((a, b) => b.updatedAt - a.updatedAt);
  app.innerHTML = `
    <h1 class="page-title">Quotations</h1>
    <p class="page-sub">${quotes.length} saved</p>
    <div class="card-app">
      <input id="qSearch" class="form-control mb-2" placeholder="Search number, customer, WhatsApp, project" autocomplete="off">
      <select id="qStatus" class="form-select">
        <option value="">All statuses</option>
        ${STATUSES.map((st) => `<option value="${st}">${st[0].toUpperCase() + st.slice(1)}</option>`).join('')}
      </select>
    </div>
    <div id="qList"></div>`;

  const draw = () => {
    const term = $('#qSearch').value.trim().toLowerCase();
    const status = $('#qStatus').value;
    const list = quotes.filter((q) => {
      if (status && q.status !== status) return false;
      if (!term) return true;
      return [q.number, q.customer?.name, q.customer?.whatsapp, q.customer?.project, q.customer?.organization]
        .some((v) => String(v || '').toLowerCase().includes(term));
    });
    $('#qList').innerHTML = list.map(quoteCard).join('')
      || '<div class="card-app text-center text-muted">No quotations found.</div>';
  };
  $('#qSearch').addEventListener('input', draw);
  $('#qStatus').addEventListener('change', draw);
  draw();
}

// ---------- Quotation editor ----------
function blankQuote(s, customer) {
  return {
    id: null, number: '', version: 1,
    quoteDate: todayISO(), validityDays: num(s.defaultValidity), status: 'draft',
    customerId: customer?.id || null,
    customer: {
      name: customer?.name || '', organization: customer?.organization || '',
      contact: customer?.contact || '', whatsapp: customer?.whatsapp || '',
      email: customer?.email || '', address: customer?.address || '',
      project: customer?.project || '', location: '',
    },
    preparedBy: '', items: [],
    discountType: 'percent', discountValue: num(s.defaultDiscountPercent),
    taxType: 'percent', taxValue: num(s.defaultTaxPercent),
    advance: 0, notes: '', history: [], versions: [],
    createdAt: null, updatedAt: null,
  };
}

function newItem(product = null) {
  return {
    id: newId('i'),
    productId: product?.id || null,
    brand: product?.brand || '',
    category: product?.category || '',
    model: product?.model || '',
    name: product?.name || '',
    description: product?.description || '',
    unit: product?.unit || 'Nos',
    qty: 1,
    unitPrice: product?.sellingPrice ?? 0,
  };
}

// Builds the stored totals for a quotation draft (used by Save, Preview and Print).
function buildRecord(quote, s) {
  const totals = calcTotals(quote.items, quote);
  const wa = normalizeWhatsApp(quote.customer.whatsapp);
  return {
    ...quote,
    customer: { ...quote.customer, whatsapp: wa.ok ? wa.value : quote.customer.whatsapp },
    items: quote.items.map((it) => ({ ...it, qty: num(it.qty), unitPrice: num(it.unitPrice) })),
    ...totals,
    validUntil: addDays(quote.quoteDate, quote.validityDays),
    number: quote.number || 'PREVIEW',
    preparedBy: quote.preparedBy || '',
    _settings: s,
  };
}

function renderItems(quote, products) {
  const box = $('#items');
  if (!quote.items.length) {
    box.innerHTML = '<div class="card-app text-center text-muted small">No items yet. Tap “Add item”.</div>';
    return;
  }
  const sorted = [...products].sort((a, b) => a.name.localeCompare(b.name));
  box.innerHTML = quote.items.map((it, i) => {
    const opts = sorted.map((p) => `<option value="${p.id}" ${it.productId === p.id ? 'selected' : ''}>${esc(p.name)}${p.model ? ' — ' + esc(p.model) : ''}</option>`).join('');
    return `
    <div class="item-card">
      <div class="d-flex justify-content-between align-items-center mb-2">
        <strong>Item ${i + 1}</strong>
        <span class="fw-bold text-navy" data-lt="${i}">${esc(fmtPKR(lineTotal(it)))}</span>
      </div>
      <label class="form-label small">Pick from catalogue</label>
      <select class="form-select mb-2" data-pick="${i}"><option value="">— Custom item —</option>${opts}</select>
      <label class="form-label small">Item name</label>
      <input class="form-control mb-2" data-item="${i}" data-f="name" value="${esc(it.name)}">
      <label class="form-label small">Description (optional)</label>
      <textarea class="form-control mb-2" rows="2" data-item="${i}" data-f="description">${esc(it.description)}</textarea>
      <div class="row g-2">
        <div class="col-6"><label class="form-label small">Brand</label><input class="form-control" data-item="${i}" data-f="brand" value="${esc(it.brand)}"></div>
        <div class="col-6"><label class="form-label small">Model</label><input class="form-control" data-item="${i}" data-f="model" value="${esc(it.model)}"></div>
        <div class="col-4"><label class="form-label small">Unit</label><input class="form-control" data-item="${i}" data-f="unit" value="${esc(it.unit)}"></div>
        <div class="col-4"><label class="form-label small">Qty</label><input type="number" min="0" step="any" class="form-control" data-item="${i}" data-f="qty" value="${it.qty}"></div>
        <div class="col-4"><label class="form-label small">Unit price</label><input type="number" min="0" step="any" class="form-control" data-item="${i}" data-f="unitPrice" value="${it.unitPrice}"></div>
      </div>
      <div class="d-flex gap-2 mt-3">
        <button class="btn btn-outline-secondary btn-sm flex-fill" type="button" data-act="dup" data-i="${i}"><i class="bi bi-files"></i> Duplicate</button>
        <button class="btn btn-outline-danger btn-sm flex-fill" type="button" data-act="del" data-i="${i}"><i class="bi bi-trash"></i> Remove</button>
      </div>
    </div>`;
  }).join('');
}

function renderSummary(quote) {
  const t = calcTotals(quote.items, quote);
  $('#summary').innerHTML = `
    <div class="list-row"><span>Subtotal</span><span>${esc(fmtPKR(t.subtotal))}</span></div>
    <div class="list-row"><span>Discount</span><span>- ${esc(fmtPKR(t.discountAmount))}</span></div>
    <div class="list-row"><span>Tax</span><span>${esc(fmtPKR(t.taxAmount))}</span></div>
    <div class="list-row fs-6"><span class="fw-bold">Grand total</span><span class="fw-bold text-navy">${esc(fmtPKR(t.grandTotal))}</span></div>
    <div class="list-row"><span>Advance</span><span>${esc(fmtPKR(t.advance))}</span></div>
    <div class="list-row"><span class="fw-semibold">Remaining balance</span><span class="fw-semibold">${esc(fmtPKR(t.remaining))}</span></div>
    <p class="small text-muted mt-2 mb-0">In words: ${esc(amountInWords(t.grandTotal))}</p>`;
}

function validateQuote(quote) {
  if (!quote.customer.name.trim()) return 'Enter the customer name.';
  if (!quote.quoteDate) return 'Choose a quotation date.';
  if (!quote.items.some((it) => it.name.trim() && num(it.qty) > 0)) {
    return 'Add at least one item with a name and a quantity.';
  }
  return '';
}

async function renderQuoteEditor(id, params) {
  const s = await getSettings();
  const customers = await db.getAll('customers');
  const products = await db.getAll('products');
  let existing = null;
  let quote;

  if (id && id !== 'new') {
    existing = await db.get('quotations', id);
    if (!existing) throw new Error('This quotation was not found.');
    quote = structuredClone(existing);
  } else {
    const c = params.get('c') ? customers.find((x) => x.id === params.get('c')) : null;
    quote = blankQuote(s, c);
  }

  app.innerHTML = `
    <h1 class="page-title">${existing ? 'Edit ' + esc(existing.number) : 'New Quotation'}</h1>
    <p class="page-sub">${existing ? 'Changes create a saved version.' : 'Number is assigned when you save.'}</p>

    <div class="card-app">
      <h2 class="h6 fw-bold text-navy">Customer</h2>
      <label class="form-label small">Load saved customer</label>
      <select class="form-select mb-2" id="custPick">
        <option value="">— Type a new customer below —</option>
        ${customers.map((c) => `<option value="${c.id}" ${quote.customerId === c.id ? 'selected' : ''}>${esc(c.name)}${c.organization ? ' (' + esc(c.organization) + ')' : ''}</option>`).join('')}
      </select>
      <div class="row g-2">
        <div class="col-12"><label class="form-label small">Customer name *</label><input class="form-control" data-cust="name" value="${esc(quote.customer.name)}"></div>
        <div class="col-12"><label class="form-label small">Organization</label><input class="form-control" data-cust="organization" value="${esc(quote.customer.organization)}"></div>
        <div class="col-6"><label class="form-label small">Contact number</label><input class="form-control" type="tel" data-cust="contact" value="${esc(quote.customer.contact)}"></div>
        <div class="col-6"><label class="form-label small">WhatsApp number</label><input class="form-control" type="tel" data-cust="whatsapp" value="${esc(quote.customer.whatsapp)}" placeholder="03001234567"></div>
        <div class="col-12"><label class="form-label small">Email</label><input class="form-control" type="email" data-cust="email" value="${esc(quote.customer.email)}"></div>
        <div class="col-12"><label class="form-label small">Address</label><textarea class="form-control" rows="2" data-cust="address">${esc(quote.customer.address)}</textarea></div>
        <div class="col-6"><label class="form-label small">Project name</label><input class="form-control" data-cust="project" value="${esc(quote.customer.project)}"></div>
        <div class="col-6"><label class="form-label small">Installation location</label><input class="form-control" data-cust="location" value="${esc(quote.customer.location)}"></div>
      </div>
      ${!existing ? `<label class="form-check mt-2"><input class="form-check-input" type="checkbox" id="saveCust" checked> <span class="small">Save this customer for future quotations</span></label>` : ''}
    </div>

    <div class="card-app">
      <div class="row g-2">
        <div class="col-6"><label class="form-label small">Quotation date</label><input class="form-control" type="date" data-top="quoteDate" value="${quote.quoteDate}"></div>
        <div class="col-6"><label class="form-label small">Valid for (days)</label><input class="form-control" type="number" min="0" data-top="validityDays" value="${quote.validityDays}"></div>
        <div class="col-6"><label class="form-label small">Status</label>
          <select class="form-select" data-top="status">${STATUSES.map((st) => `<option value="${st}" ${quote.status === st ? 'selected' : ''}>${st[0].toUpperCase() + st.slice(1)}</option>`).join('')}</select></div>
        <div class="col-6"><label class="form-label small">Prepared by</label><input class="form-control" data-top="preparedBy" value="${esc(quote.preparedBy)}"></div>
      </div>
    </div>

    <div class="d-flex justify-content-between align-items-center mb-2">
      <h2 class="h6 fw-bold text-navy mb-0">Items</h2>
      <button class="btn btn-primary btn-sm" type="button" data-act="add"><i class="bi bi-plus-lg"></i> Add item</button>
    </div>
    <div id="items"></div>

    <div class="card-app">
      <h2 class="h6 fw-bold text-navy">Discount and tax</h2>
      <div class="row g-2">
        <div class="col-6"><label class="form-label small">Discount type</label>
          <select class="form-select" data-top="discountType"><option value="percent" ${quote.discountType === 'percent' ? 'selected' : ''}>Percent (%)</option><option value="fixed" ${quote.discountType === 'fixed' ? 'selected' : ''}>Fixed (PKR)</option></select></div>
        <div class="col-6"><label class="form-label small">Discount value</label><input class="form-control" type="number" min="0" step="any" data-top="discountValue" value="${quote.discountValue}"></div>
        <div class="col-6"><label class="form-label small">Tax type</label>
          <select class="form-select" data-top="taxType"><option value="percent" ${quote.taxType === 'percent' ? 'selected' : ''}>Percent (%)</option><option value="fixed" ${quote.taxType === 'fixed' ? 'selected' : ''}>Fixed (PKR)</option></select></div>
        <div class="col-6"><label class="form-label small">Tax value</label><input class="form-control" type="number" min="0" step="any" data-top="taxValue" value="${quote.taxValue}"></div>
        <div class="col-12"><label class="form-label small">Advance payment (PKR)</label><input class="form-control" type="number" min="0" step="any" data-top="advance" value="${quote.advance}"></div>
      </div>
    </div>

    <div class="card-app"><div id="summary"></div></div>

    <div class="card-app">
      <label class="form-label small">Notes (internal, not printed)</label>
      <textarea class="form-control" rows="2" data-top="notes">${esc(quote.notes)}</textarea>
    </div>

    <div class="card-app">
      <div class="d-grid gap-2">
        <button class="btn btn-navy" type="button" id="saveBtn"><i class="bi bi-save"></i> ${existing ? 'Update quotation' : 'Save quotation'}</button>
        <div class="row g-2">
          <div class="col-6"><button class="btn btn-outline-primary w-100" type="button" id="previewBtn"><i class="bi bi-eye"></i> Preview</button></div>
          <div class="col-6"><button class="btn btn-outline-primary w-100" type="button" id="printBtn"><i class="bi bi-printer"></i> Print</button></div>
          <div class="col-12"><button class="btn btn-success w-100" type="button" id="pdfBtn"><i class="bi bi-whatsapp"></i> Share PDF on WhatsApp</button></div>
          <div class="col-12"><button class="btn btn-outline-success w-100" type="button" id="msgBtn"><i class="bi bi-chat-text"></i> WhatsApp message only</button></div>
          ${existing ? `
          <div class="col-6"><button class="btn btn-outline-secondary w-100" type="button" id="copyBtn"><i class="bi bi-files"></i> Duplicate</button></div>
          <div class="col-6"><button class="btn btn-outline-danger w-100" type="button" id="delBtn"><i class="bi bi-trash"></i> Delete</button></div>` : ''}
        </div>
      </div>
    </div>`;

  // Keep the selected product line items in sync with a customer pick
  $('#custPick').addEventListener('change', (e) => {
    const c = customers.find((x) => x.id === e.target.value);
    quote.customerId = c?.id || null;
    if (c) {
      quote.customer = {
        ...quote.customer, name: c.name, organization: c.organization || '', contact: c.contact || '',
        whatsapp: c.whatsapp || '', email: c.email || '', address: c.address || '', project: c.project || '',
      };
      ['name', 'organization', 'contact', 'whatsapp', 'email', 'address', 'project'].forEach((f) => {
        const el = document.querySelector(`[data-cust="${f}"]`);
        if (el) el.value = quote.customer[f];
      });
    }
  });

  const recalc = () => renderSummary(quote);

  // Typing: update the draft without re-drawing the form (keeps keyboard open)
  app.addEventListener('input', onFieldInput);
  app.addEventListener('change', onFieldChange);
  app.addEventListener('click', onActionClick);

  function onFieldInput(e) {
    const t = e.target;
    if (t.dataset.item !== undefined) {
      const it = quote.items[Number(t.dataset.item)];
      if (!it) return;
      const f = t.dataset.f;
      it[f] = ['qty', 'unitPrice'].includes(f) ? num(t.value) : t.value;
      if (['qty', 'unitPrice'].includes(f)) {
        const lt = document.querySelector(`[data-lt="${t.dataset.item}"]`);
        if (lt) lt.textContent = fmtPKR(lineTotal(it));
      }
      return recalc();
    }
    if (t.dataset.cust) {
      quote.customer[t.dataset.cust] = t.value;
      return;
    }
    if (t.dataset.top) {
      const key = t.dataset.top;
      quote[key] = ['discountValue', 'taxValue', 'advance', 'validityDays'].includes(key) ? num(t.value) : t.value;
      recalc();
    }
  }

  function onFieldChange(e) {
    const t = e.target;
    if (t.dataset.pick !== undefined) {
      const i = Number(t.dataset.pick);
      const p = products.find((x) => x.id === t.value);
      if (p) quote.items[i] = { ...quote.items[i], ...newItem(p), id: quote.items[i].id, qty: quote.items[i].qty || 1 };
      else quote.items[i].productId = null;
      renderItems(quote, products);
      return recalc();
    }
    if (t.dataset.top) onFieldInput(e);
  }

  async function onActionClick(e) {
    const btn = e.target.closest('button');
    if (!btn) return;
    const act = btn.dataset.act;
    if (act === 'add') { quote.items.push(newItem()); renderItems(quote, products); return recalc(); }
    if (act === 'dup') {
      const i = Number(btn.dataset.i);
      quote.items.splice(i + 1, 0, { ...structuredClone(quote.items[i]), id: newId('i') });
      renderItems(quote, products); return recalc();
    }
    if (act === 'del') {
      quote.items.splice(Number(btn.dataset.i), 1);
      renderItems(quote, products); return recalc();
    }
    const actions = {
      saveBtn: () => saveQuote(quote, existing, s, customers),
      previewBtn: () => openPreview(buildRecord(quote, s)),
      printBtn: () => printQuote(buildRecord(quote, s)),
      pdfBtn: () => shareQuotePdf(buildRecord(quote, s)),
      msgBtn: () => openWhatsApp(buildRecord(quote, s).customer.whatsapp, quoteMessage(buildRecord(quote, s))),
      copyBtn: () => duplicateQuote(existing),
      delBtn: () => deleteQuote(existing),
    };
    if (actions[btn.id]) {
      btn.disabled = true;
      try { await actions[btn.id](); } finally { btn.disabled = false; }
    }
  }

  renderItems(quote, products);
  renderSummary(quote);

  // route() calls this when the user leaves the editor
  window.__pageCleanup = () => {
    app.removeEventListener('input', onFieldInput);
    app.removeEventListener('change', onFieldChange);
    app.removeEventListener('click', onActionClick);
  };
}

async function saveQuote(quote, existing, s, customers) {
  const error = validateQuote(quote);
  if (error) return toast(error, true);

  const wa = normalizeWhatsApp(quote.customer.whatsapp);
  if (!wa.ok) return toast('WhatsApp: ' + wa.error, true);
  quote.customer.whatsapp = wa.value;

  const now = Date.now();
  const record = buildRecord(quote, s);
  delete record._settings;
  record.updatedAt = now;

  if (!existing) {
    record.id = newId('q');
    record.createdAt = now;
    record.number = `${s.quotationPrefix || 'CQ'}-${String(num(s.nextNumber)).padStart(4, '0')}`;
    record.version = 1;
    record.versions = [];
    record.history = [{ from: null, to: record.status, at: now }];
    await saveSettings({ nextNumber: num(s.nextNumber) + 1 });
  } else {
    if (existing.status !== record.status) {
      record.history = [...(existing.history || []), { from: existing.status, to: record.status, at: now }];
    }
    const { versions, ...snapshot } = existing;
    record.version = (existing.version || 1) + 1;
    record.versions = [...(versions || []), { version: existing.version || 1, savedAt: now, snapshot }].slice(-20);
    record.number = existing.number;
    record.createdAt = existing.createdAt;
    record.id = existing.id;
  }

  // Save the customer to the customer list, if asked and not already there
  const saveCust = document.getElementById('saveCust');
  if (!record.customerId && saveCust?.checked) {
    const dup = customers.find((c) => c.name.trim().toLowerCase() === record.customer.name.trim().toLowerCase()
      && (c.whatsapp || '') === (record.customer.whatsapp || ''));
    if (dup) {
      record.customerId = dup.id;
    } else {
      const c = {
        id: newId('c'), customerCode: '', name: record.customer.name.trim(),
        organization: record.customer.organization, contact: record.customer.contact,
        whatsapp: record.customer.whatsapp, email: record.customer.email, address: record.customer.address,
        city: '', project: record.customer.project, notes: '', registrationDate: todayISO(), createdAt: now,
      };
      await db.put('customers', c);
      record.customerId = c.id;
    }
  }

  await db.put('quotations', record);
  toast(`Saved ${record.number}`);
  location.hash = `#quote/${record.id}`;
  return record;
}

async function duplicateQuote(existing) {
  const s = await getSettings();
  const now = Date.now();
  const copy = {
    ...structuredClone(existing),
    id: newId('q'), status: 'draft', quoteDate: todayISO(),
    createdAt: now, updatedAt: now, version: 1, versions: [],
    history: [{ from: null, to: 'draft', at: now }],
  };
  copy.number = `${s.quotationPrefix || 'CQ'}-${String(num(s.nextNumber)).padStart(4, '0')}`;
  copy.validUntil = addDays(copy.quoteDate, copy.validityDays);
  await saveSettings({ nextNumber: num(s.nextNumber) + 1 });
  await db.put('quotations', copy);
  toast(`Copied as ${copy.number}`);
  location.hash = `#quote/${copy.id}`;
}

async function deleteQuote(existing) {
  if (!confirm(`Delete ${existing.number}? This cannot be undone.`)) return;
  await db.remove('quotations', existing.id);
  toast('Quotation deleted');
  location.hash = '#quotes';
}

// ---------- Quotation document (A4), used for preview, print and PDF ----------
function quoteMessage(q) {
  const s = q._settings || settings;
  return [
    'Dear Customer,',
    '',
    'Your CCTV quotation is ready.',
    '',
    `Quotation No: ${q.number}`,
    `Customer: ${q.customer.name}`,
    `Project: ${q.customer.project || '-'}`,
    `Grand Total: PKR ${fmtNum(q.grandTotal)}`,
    '',
    'Thank you for your business.',
    s?.companyName ? `\n${s.companyName}` : '',
  ].join('\n');
}

function quoteHTML(q, s) {
  const c = q.customer || {};
  const rows = q.items.map((it, i) => `
    <tr>
      <td class="c">${i + 1}</td>
      <td>${esc(it.brand || '-')}</td>
      <td>${esc(it.model || '-')}</td>
      <td>${esc(it.name)}${s.showSpecs && it.description ? `<div class="desc">${esc(it.description).replace(/\n/g, '<br>')}</div>` : ''}</td>
      <td class="c">${esc(it.unit)}</td>
      <td class="r">${esc(String(num(it.qty)))}</td>
      <td class="r">${esc(fmtNum(it.unitPrice))}</td>
      <td class="r">${esc(fmtNum(lineTotal(it)))}</td>
    </tr>`).join('');

  const discLabel = q.discountType === 'percent' ? `Discount (${num(q.discountValue)}%)` : 'Discount';
  const taxLabel = q.taxType === 'percent' ? `Tax (${num(q.taxValue)}%)` : 'Tax';
  const labels = String(s.signatureLabels || '').split(',').map((x) => x.trim()).filter(Boolean);
  const terms = String(s.terms || '').split('\n').map((x) => x.trim()).filter(Boolean);
  const contact = [
    s.companyPhone && `Tel: ${s.companyPhone}`,
    s.companyWhatsapp && `WhatsApp: ${s.companyWhatsapp}`,
    s.companyEmail,
    s.companyWebsite,
  ].filter(Boolean).map(esc).join(' | ');

  return `
  <div class="qpage">
    <header class="q-head logo-${esc(s.logoPosition || 'left')}">
      ${s.logo ? `<img class="q-logo" src="${s.logo}" alt="">` : ''}
      <div class="q-company">
        <h1>${esc(s.companyName)}</h1>
        <div>${esc(s.companyAddress)}</div>
        <div>${contact}</div>
      </div>
      <div class="q-title">
        <h2>${esc(s.quotationTitle)}</h2>
        ${s.quotationSubtitle ? `<div>${esc(s.quotationSubtitle)}</div>` : ''}
      </div>
    </header>

    <div class="q-meta">
      <div><b>Quotation No:</b> ${esc(q.number)}</div>
      <div><b>Date:</b> ${esc(fmtDate(q.quoteDate))}</div>
      <div><b>Valid until:</b> ${esc(fmtDate(q.validUntil))}</div>
      <div><b>Prepared by:</b> ${esc(q.preparedBy)}</div>
      <div class="span2"><b>Customer:</b> ${esc(c.name)}${c.organization ? ' — ' + esc(c.organization) : ''}</div>
      ${c.contact ? `<div><b>Contact:</b> ${esc(c.contact)}</div>` : ''}
      ${s.showCustomerWhatsapp && c.whatsapp ? `<div><b>WhatsApp:</b> ${esc(c.whatsapp)}</div>` : ''}
      ${s.showCustomerEmail && c.email ? `<div class="span2"><b>Email:</b> ${esc(c.email)}</div>` : ''}
      ${c.address ? `<div class="span2"><b>Address:</b> ${esc(c.address)}</div>` : ''}
      ${c.project ? `<div><b>Project:</b> ${esc(c.project)}</div>` : ''}
      ${c.location ? `<div><b>Installation location:</b> ${esc(c.location)}</div>` : ''}
    </div>

    <table class="q-table">
      <thead>
        <tr><th>S.No</th><th>Brand</th><th>Model</th><th>Description</th><th>Unit</th><th>Qty</th><th>Unit Price</th><th>Total</th></tr>
      </thead>
      <tbody>${rows}</tbody>
    </table>

    <table class="q-sum">
      <tr><td>Subtotal</td><td class="r">${esc(fmtNum(q.subtotal))}</td></tr>
      <tr><td>${esc(discLabel)}</td><td class="r">${esc(fmtNum(q.discountAmount))}</td></tr>
      <tr><td>${esc(taxLabel)}</td><td class="r">${esc(fmtNum(q.taxAmount))}</td></tr>
      <tr class="grand"><td>Grand Total (${esc(s.currency || 'PKR')})</td><td class="r">${esc(fmtNum(q.grandTotal))}</td></tr>
      <tr><td>Advance Payment</td><td class="r">${esc(fmtNum(q.advance))}</td></tr>
      <tr><td>Remaining Balance</td><td class="r">${esc(fmtNum(q.remaining))}</td></tr>
    </table>

    <p class="words"><b>Amount in words:</b> ${esc(amountInWords(q.grandTotal))}</p>

    ${terms.length ? `<div class="terms"><b>Terms and conditions</b><ol>${terms.map((t) => `<li>${esc(t)}</li>`).join('')}</ol></div>` : ''}

    <div class="sigs">
      ${labels.map((l) => `<div class="sig"><div class="line"></div>${esc(l)}</div>`).join('')}
    </div>

    ${s.footerText ? `<footer class="q-foot">${esc(s.footerText)}</footer>` : ''}
  </div>`;
}

function openPreview(record) {
  const s = record._settings || settings;
  const sh = sheet(`Preview ${record.number}`, `
    <div class="d-grid gap-2 mb-3 no-print">
      <button class="btn btn-navy" type="button" data-prev="print"><i class="bi bi-printer"></i> Print</button>
      <button class="btn btn-success" type="button" data-prev="pdf"><i class="bi bi-whatsapp"></i> Share PDF on WhatsApp</button>
    </div>
    <div class="preview-scroll">${quoteHTML(record, s)}</div>`);
  sh.body.addEventListener('click', (e) => {
    const b = e.target.closest('[data-prev]');
    if (!b) return;
    if (b.dataset.prev === 'print') printQuote(record);
    if (b.dataset.prev === 'pdf') shareQuotePdf(record);
  });
}

function printQuote(record) {
  const s = record._settings || settings;
  const area = document.getElementById('printArea');
  area.innerHTML = quoteHTML(record, s);
  setTimeout(() => {
    window.print();
    setTimeout(() => { area.innerHTML = ''; }, 500);
  }, 50);
}

function openWhatsApp(number, text) {
  const digits = waDigits(number);
  const base = digits ? `https://wa.me/${digits}` : 'https://wa.me/';
  const url = text ? `${base}?text=${encodeURIComponent(text)}` : base;
  window.open(url, '_blank', 'noopener');
}

async function shareQuotePdf(record) {
  const s = record._settings || settings;
  const src = document.getElementById('pdfSource');
  src.innerHTML = quoteHTML(record, s);
  try {
    await loadScript(HTML2PDF_URL);
    const blob = await window.html2pdf().set({
      margin: [10, 10, 12, 10],
      filename: `${record.number}.pdf`,
      image: { type: 'jpeg', quality: 0.95 },
      html2canvas: { scale: 2, useCORS: true, backgroundColor: '#ffffff' },
      jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' },
      pagebreak: { mode: ['css', 'legacy'], avoid: 'tr' },
    }).from(src).outputPdf('blob');

    const file = new File([blob], `${record.number}.pdf`, { type: 'application/pdf' });
    const message = quoteMessage(record);

    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: `Quotation ${record.number}`, text: message });
        return;
      } catch (err) {
        if (err.name === 'AbortError') return; // user cancelled
      }
    }
    // Fallback: download the PDF, then open the WhatsApp chat with the message
    download(blob, file.name);
    openWhatsApp(record.customer.whatsapp, message);
    toast('PDF downloaded. Attach it in WhatsApp from your Downloads.');
  } catch (err) {
    toast(err.message || 'Could not create the PDF.', true);
  } finally {
    src.innerHTML = '';
  }
}

// ---------- Customers ----------
function customerCard(c) {
  const wa = normalizeWhatsApp(c.whatsapp);
  return `
    <div class="card-app">
      <a class="text-decoration-none text-reset d-block" href="#customer/${c.id}">
        <div class="fw-bold">${esc(c.name)}</div>
        <div class="small text-muted">${esc(c.organization || '')}${c.project ? ' · ' + esc(c.project) : ''}</div>
        <div class="small">${esc(c.whatsapp || c.contact || 'No number')}</div>
      </a>
      <div class="d-flex gap-2 mt-2">
        ${wa.ok && wa.value ? `<button class="btn btn-success btn-sm flex-fill" type="button" data-wa="${esc(wa.value)}"><i class="bi bi-whatsapp"></i> WhatsApp</button>` : ''}
        <a class="btn btn-outline-primary btn-sm flex-fill" href="#quote/new?c=${c.id}"><i class="bi bi-file-earmark-plus"></i> Quote</a>
      </div>
    </div>`;
}

async function renderCustomers() {
  const customers = (await db.getAll('customers')).sort((a, b) => a.name.localeCompare(b.name));
  app.innerHTML = `
    <div class="d-flex justify-content-between align-items-center mb-2">
      <div><h1 class="page-title mb-0">Customers</h1><div class="page-sub mb-0">${customers.length} saved</div></div>
      <a class="btn btn-primary btn-sm" href="#customer/new"><i class="bi bi-person-plus"></i> Add</a>
    </div>
    <div class="card-app"><input id="cSearch" class="form-control" placeholder="Search name, organization, number, project" autocomplete="off"></div>
    <div id="cList"></div>`;

  const draw = () => {
    const term = $('#cSearch').value.trim().toLowerCase();
    const list = customers.filter((c) => !term || [c.name, c.organization, c.whatsapp, c.contact, c.project]
      .some((v) => String(v || '').toLowerCase().includes(term)));
    $('#cList').innerHTML = list.map(customerCard).join('') || '<div class="card-app text-center text-muted">No customers found.</div>';
  };
  $('#cSearch').addEventListener('input', draw);
  draw();

  app.onclick = (e) => {
    const b = e.target.closest('[data-wa]');
    if (b) openWhatsApp(b.dataset.wa, '');
  };
}

async function renderCustomerForm(id) {
  const existing = id && id !== 'new' ? await db.get('customers', id) : null;
  if (id && id !== 'new' && !existing) throw new Error('Customer not found.');
  const c = existing || { name: '', organization: '', contact: '', whatsapp: '', email: '', address: '', city: '', project: '', notes: '', registrationDate: todayISO() };
  app.innerHTML = `
    <h1 class="page-title">${existing ? 'Edit customer' : 'New customer'}</h1>
    <form class="card-app" id="cForm" novalidate>
      <label class="form-label">Customer name *</label><input class="form-control mb-2" name="name" value="${esc(c.name)}" required>
      <label class="form-label">Organization</label><input class="form-control mb-2" name="organization" value="${esc(c.organization)}">
      <label class="form-label">Contact number</label><input class="form-control mb-2" name="contact" type="tel" value="${esc(c.contact)}">
      <label class="form-label">WhatsApp number</label>
      <input class="form-control mb-1" name="whatsapp" type="tel" value="${esc(c.whatsapp)}" placeholder="03001234567 or +44...">
      <div class="form-text mb-2">Pakistan numbers: 03XX or +92. Other countries: include the + and country code.</div>
      <label class="form-label">Email</label><input class="form-control mb-2" name="email" type="email" value="${esc(c.email)}">
      <label class="form-label">Address</label><textarea class="form-control mb-2" name="address" rows="2">${esc(c.address)}</textarea>
      <div class="row g-2">
        <div class="col-6"><label class="form-label">City</label><input class="form-control mb-2" name="city" value="${esc(c.city)}"></div>
        <div class="col-6"><label class="form-label">Project name</label><input class="form-control mb-2" name="project" value="${esc(c.project)}"></div>
      </div>
      <label class="form-label">Registration date</label><input class="form-control mb-2" name="registrationDate" type="date" value="${c.registrationDate}">
      <label class="form-label">Notes</label><textarea class="form-control mb-3" name="notes" rows="2">${esc(c.notes)}</textarea>
      <div id="cErr" class="text-danger small mb-2"></div>
      <button class="btn btn-navy w-100 mb-2" type="submit">Save customer</button>
      ${existing ? '<button class="btn btn-outline-danger w-100" type="button" id="cDel">Delete customer</button>' : ''}
    </form>`;

  $('#cForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target;
    const v = (k) => f.elements.namedItem(k).value.trim();
    if (!v('name')) return ($('#cErr').textContent = 'Enter the customer name.');
    const wa = normalizeWhatsApp(v('whatsapp'));
    if (!wa.ok) return ($('#cErr').textContent = 'WhatsApp: ' + wa.error);
    if (v('email') && !/^\S+@\S+\.\S+$/.test(v('email'))) return ($('#cErr').textContent = 'Check the email address.');
    const record = {
      ...(existing || {}), id: existing?.id || newId('c'),
      customerCode: existing?.customerCode || '',
      name: v('name'), organization: v('organization'), contact: v('contact'),
      whatsapp: wa.value, email: v('email'), address: f.address.value.trim(),
      city: v('city'), project: v('project'), notes: f.notes.value.trim(),
      registrationDate: v('registrationDate') || todayISO(), createdAt: existing?.createdAt || Date.now(),
    };
    await db.put('customers', record);
    toast('Customer saved');
    location.hash = '#customers';
  });

  $('#cDel')?.addEventListener('click', async () => {
    if (!confirm(`Delete ${existing.name}? Their saved quotations stay, with the details copied at the time.`)) return;
    await db.remove('customers', existing.id);
    toast('Customer deleted');
    location.hash = '#customers';
  });
}

// ---------- Products (catalogue) ----------
function productCard(p) {
  return `
    <a class="card-app d-block text-decoration-none text-reset" href="#product/${p.id}">
      <div class="d-flex justify-content-between align-items-start gap-2">
        <div>
          <div class="fw-semibold">${esc(p.name)}</div>
          <div class="small text-muted">${esc([p.brand, p.model, p.category].filter(Boolean).join(' · ') || (p.excelGroup ? 'From Excel: ' + p.excelGroup : 'No details yet'))}</div>
        </div>
        <span class="badge text-bg-${p.status === 'active' ? 'success' : p.status === 'discontinued' ? 'secondary' : 'warning'}">${p.status === 'active' ? 'Active' : p.status === 'discontinued' ? 'Discontinued' : 'Needs review'}</span>
      </div>
      <div class="small mt-1">Price: <b>${p.sellingPrice != null ? esc(fmtPKR(p.sellingPrice)) : 'not set'}</b> · ${esc(p.unit)}</div>
    </a>`;
}

async function renderProducts() {
  const products = (await db.getAll('products')).sort((a, b) => a.name.localeCompare(b.name));
  app.innerHTML = `
    <div class="d-flex justify-content-between align-items-center mb-2">
      <div><h1 class="page-title mb-0">CCTV Products</h1><div class="page-sub mb-0">${products.length} items · ${products.filter((p) => p.status === 'needs_review').length} need review</div></div>
      <a class="btn btn-primary btn-sm" href="#product/new"><i class="bi bi-plus-lg"></i> Add</a>
    </div>
    <div class="card-app">
      <input id="pSearch" class="form-control mb-2" placeholder="Search name, model, brand" autocomplete="off">
      <select id="pStatus" class="form-select">
        <option value="">All</option><option value="needs_review">Needs review</option><option value="active">Active</option><option value="discontinued">Discontinued</option>
      </select>
    </div>
    <div id="pList"></div>`;

  const draw = () => {
    const term = $('#pSearch').value.trim().toLowerCase();
    const st = $('#pStatus').value;
    const list = products.filter((p) => (!st || p.status === st) && (!term || [p.name, p.model, p.brand, p.category]
      .some((v) => String(v || '').toLowerCase().includes(term))));
    $('#pList').innerHTML = list.map(productCard).join('') || '<div class="card-app text-center text-muted">No products found.</div>';
  };
  $('#pSearch').addEventListener('input', draw);
  $('#pStatus').addEventListener('change', draw);
  draw();
}

async function renderProductForm(id) {
  const existing = id && id !== 'new' ? await db.get('products', id) : null;
  if (id && id !== 'new' && !existing) throw new Error('Product not found.');
  const p = existing || { name: '', brand: '', category: '', model: '', unit: 'Nos', sellingPrice: null, purchasePrice: null, status: 'active', description: '', warranty: '', specs: {}, priceHistory: [] };
  const sp = p.specs || {};
  const specFields = [
    ['resolution', 'Resolution'], ['lensType', 'Lens type'], ['focalLength', 'Focal length'], ['opticalZoom', 'Optical zoom'],
    ['nightVision', 'Night vision'], ['irDistance', 'IR distance'], ['audioSupport', 'Audio support'], ['microphone', 'Microphone'],
    ['speaker', 'Speaker'], ['storageSupport', 'Storage support'], ['networkSupport', 'Network support'],
    ['weatherProtection', 'Weather protection'], ['powerRequirements', 'Power requirements'],
  ];
  app.innerHTML = `
    <h1 class="page-title">${existing ? 'Edit product' : 'New product'}</h1>
    ${existing?.excelGroup ? `<p class="page-sub">Source: ${esc(existing.source)} (${esc(existing.excelGroup)}). Excel qty: ${esc(existing.excelQty ?? '-')}</p>` : ''}
    <form class="card-app" id="pForm" novalidate>
      <label class="form-label">Product name *</label><input class="form-control mb-2" name="name" value="${esc(p.name)}" required>
      <div class="row g-2">
        <div class="col-6"><label class="form-label">Brand</label>
          <select class="form-select mb-2" name="brand"><option value="">— Not set —</option>${BRANDS.map((b) => `<option ${p.brand === b ? 'selected' : ''}>${esc(b)}</option>`).join('')}</select></div>
        <div class="col-6"><label class="form-label">Category</label>
          <select class="form-select mb-2" name="category"><option value="">— Not set —</option>${CATEGORIES.map((c) => `<option ${p.category === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></div>
        <div class="col-6"><label class="form-label">Official model number</label><input class="form-control mb-2" name="model" value="${esc(p.model)}"></div>
        <div class="col-6"><label class="form-label">Unit</label><input class="form-control mb-2" name="unit" value="${esc(p.unit)}"></div>
        <div class="col-6"><label class="form-label">Selling price (PKR)</label><input class="form-control mb-2" type="number" min="0" step="any" name="sellingPrice" value="${p.sellingPrice ?? ''}"></div>
        <div class="col-6"><label class="form-label">Purchase price (PKR)</label><input class="form-control mb-2" type="number" min="0" step="any" name="purchasePrice" value="${p.purchasePrice ?? ''}"></div>
        <div class="col-12"><label class="form-label">Status</label>
          <select class="form-select mb-2" name="status">
            <option value="needs_review" ${p.status === 'needs_review' ? 'selected' : ''}>Needs review</option>
            <option value="active" ${p.status === 'active' ? 'selected' : ''}>Active</option>
            <option value="discontinued" ${p.status === 'discontinued' ? 'selected' : ''}>Discontinued</option>
          </select></div>
      </div>
      <label class="form-label">Description</label><textarea class="form-control mb-2" name="description" rows="2">${esc(p.description)}</textarea>
      <label class="form-label">Warranty</label><input class="form-control mb-3" name="warranty" value="${esc(p.warranty)}">
      <h2 class="h6 fw-bold text-navy">Specifications (from official datasheet)</h2>
      ${specFields.map(([k, label]) => `<label class="form-label small">${label}</label><input class="form-control form-control-sm mb-2" name="spec_${k}" value="${esc(sp[k] || '')}">`).join('')}
      <div id="pErr" class="text-danger small my-2"></div>
      <button class="btn btn-navy w-100 mb-2" type="submit">Save product</button>
      ${existing ? '<button class="btn btn-outline-danger w-100" type="button" id="pDel">Delete product</button>' : ''}
      ${existing?.priceHistory?.length ? `<h2 class="h6 fw-bold text-navy mt-3">Price history</h2>${existing.priceHistory.slice(-5).reverse().map((h) => `<div class="list-row small"><span>${new Date(h.at).toLocaleDateString('en-GB')}</span><span>${esc(h.selling != null ? fmtPKR(h.selling) : '-')}</span></div>`).join('')}` : ''}
    </form>`;

  $('#pForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target;
    const name = f.elements.namedItem('name').value.trim();
    if (!name) return ($('#pErr').textContent = 'Enter the product name.');
    const sell = f.sellingPrice.value === '' ? null : round2(f.sellingPrice.value);
    const buy = f.purchasePrice.value === '' ? null : round2(f.purchasePrice.value);
    if (sell !== null && sell < 0) return ($('#pErr').textContent = 'Price cannot be negative.');
    const specs = {};
    specFields.forEach(([k]) => { specs[k] = f[`spec_${k}`].value.trim(); });
    const now = Date.now();
    const history = [...(existing?.priceHistory || [])];
    if (!existing || existing.sellingPrice !== sell || existing.purchasePrice !== buy) {
      history.push({ at: now, selling: sell, purchase: buy });
    }
    const record = {
      ...(existing || {}), id: existing?.id || newId('p'),
      name, brand: f.brand.value, category: f.category.value, model: f.model.value.trim(),
      unit: f.unit.value.trim() || 'Nos', sellingPrice: sell, purchasePrice: buy,
      status: f.status.value, description: f.description.value.trim(), warranty: f.warranty.value.trim(),
      specs, priceHistory: history, source: existing?.source || 'manual',
    };
    await db.put('products', record);
    toast('Product saved');
    location.hash = '#products';
  });

  $('#pDel')?.addEventListener('click', async () => {
    if (!confirm(`Delete ${existing.name} from the catalogue? Old quotations keep their copy.`)) return;
    await db.remove('products', existing.id);
    toast('Product deleted');
    location.hash = '#products';
  });
}

// ---------- More menu ----------
function renderMore() {
  const items = [
    ['products', 'bi-camera-video', 'CCTV Products'],
    ['settings', 'bi-gear', 'Settings'],
    ['backup', 'bi-cloud-arrow-up', 'Backup, Restore and Export'],
  ];
  app.innerHTML = `
    <h1 class="page-title">More</h1>
    <p class="page-sub">Catalogue and administration</p>
    ${items.map(([r, icon, label]) => `
      <a class="menu-tile" href="#${r}"><i class="bi ${icon}"></i><span class="fw-semibold">${label}</span><i class="bi bi-chevron-right ms-auto text-muted"></i></a>`).join('')}
    <div class="card-app mt-3">
      <div class="list-row"><span class="text-muted">Storage</span><span class="fw-semibold">This phone</span></div>
      <div class="list-row"><span class="text-muted">Password lock</span><span class="badge text-bg-success">On</span></div>
    </div>`;
}

// ---------- Settings ----------
async function renderSettings() {
  const s = await getSettings();
  const toggle = (key, label) => `
    <div class="form-check form-switch mb-2">
      <input class="form-check-input" type="checkbox" role="switch" name="${key}" id="sw_${key}" ${s[key] ? 'checked' : ''}>
      <label class="form-check-label" for="sw_${key}">${label}</label>
    </div>`;
  app.innerHTML = `
    <h1 class="page-title">Settings</h1>
    <p class="page-sub">These details appear on every quotation. Nothing is hardcoded.</p>

    <form id="sForm" class="card-app" novalidate>
      <h2 class="h6 fw-bold text-navy">Company</h2>
      <label class="form-label">Company name</label><input class="form-control mb-2" name="companyName" value="${esc(s.companyName)}">
      <label class="form-label">Address</label><textarea class="form-control mb-2" name="companyAddress" rows="2">${esc(s.companyAddress)}</textarea>
      <div class="row g-2">
        <div class="col-6"><label class="form-label">Phone</label><input class="form-control mb-2" name="companyPhone" value="${esc(s.companyPhone)}"></div>
        <div class="col-6"><label class="form-label">WhatsApp</label><input class="form-control mb-2" name="companyWhatsapp" value="${esc(s.companyWhatsapp)}"></div>
        <div class="col-6"><label class="form-label">Email</label><input class="form-control mb-2" name="companyEmail" value="${esc(s.companyEmail)}"></div>
        <div class="col-6"><label class="form-label">Website</label><input class="form-control mb-2" name="companyWebsite" value="${esc(s.companyWebsite)}"></div>
      </div>
      <label class="form-label">Logo (PNG or JPG, under 400 KB)</label>
      <input class="form-control mb-2" type="file" accept="image/png,image/jpeg" id="logoFile">
      ${s.logo ? `<div class="d-flex align-items-center gap-2 mb-2"><img src="${s.logo}" alt="Logo" style="height:48px"><button type="button" class="btn btn-outline-danger btn-sm" id="logoRemove">Remove logo</button></div>` : ''}
      <label class="form-label">Logo position</label>
      <select class="form-select mb-2" name="logoPosition">
        ${['left', 'center', 'right'].map((p) => `<option value="${p}" ${s.logoPosition === p ? 'selected' : ''}>${p[0].toUpperCase() + p.slice(1)}</option>`).join('')}
      </select>
    </form>

    <div class="card-app" id="sQuote">
      <h2 class="h6 fw-bold text-navy">Quotation</h2>
      <label class="form-label">Quotation title</label><input class="form-control mb-2" name="quotationTitle" form="sForm" value="${esc(s.quotationTitle)}">
      <label class="form-label">Subtitle</label><input class="form-control mb-2" name="quotationSubtitle" form="sForm" value="${esc(s.quotationSubtitle)}">
      <div class="row g-2">
        <div class="col-6"><label class="form-label">Number prefix</label><input class="form-control mb-2" name="quotationPrefix" form="sForm" value="${esc(s.quotationPrefix)}"></div>
        <div class="col-6"><label class="form-label">Next number</label><input class="form-control mb-2" type="number" min="1" name="nextQuoteNumber" form="sForm" value="${num(s.nextNumber)}"></div>
        <div class="col-4"><label class="form-label">Valid days</label><input class="form-control mb-2" type="number" min="0" name="defaultValidity" form="sForm" value="${num(s.defaultValidity)}"></div>
        <div class="col-4"><label class="form-label">Default tax %</label><input class="form-control mb-2" type="number" min="0" step="any" name="defaultTaxPercent" form="sForm" value="${num(s.defaultTaxPercent)}"></div>
        <div class="col-4"><label class="form-label">Default disc. %</label><input class="form-control mb-2" type="number" min="0" step="any" name="defaultDiscountPercent" form="sForm" value="${num(s.defaultDiscountPercent)}"></div>
      </div>
      <label class="form-label">Terms and conditions (one per line)</label>
      <textarea class="form-control mb-2" rows="4" name="terms" form="sForm">${esc(s.terms)}</textarea>
      <label class="form-label">Signature labels (comma separated)</label>
      <input class="form-control mb-2" name="signatureLabels" form="sForm" value="${esc(s.signatureLabels)}">
      <label class="form-label">Footer text</label>
      <input class="form-control mb-2" name="footerText" form="sForm" value="${esc(s.footerText)}">
    </div>

    <div class="card-app">
      <h2 class="h6 fw-bold text-navy">Print options</h2>
      ${toggle('showCustomerWhatsapp', 'Show customer WhatsApp number')}
      ${toggle('showCustomerEmail', 'Show customer email')}
      ${toggle('showSpecs', 'Show product descriptions')}
    </div>

    <div class="d-grid gap-2 mb-3">
      <button class="btn btn-navy" type="submit" form="sForm" id="sSave">Save settings</button>
    </div>

    <div class="card-app">
      <h2 class="h6 fw-bold text-navy">Change password</h2>
      <input class="form-control mb-2" type="password" id="pwOld" placeholder="Current password" autocomplete="current-password">
      <input class="form-control mb-2" type="password" id="pwNew" placeholder="New password (6+ characters)" autocomplete="new-password">
      <button class="btn btn-outline-primary w-100" type="button" id="pwBtn">Change password</button>
    </div>`;

  // Logo handling
  $('#logoFile').addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (!file) return;
    if (file.size > 400 * 1024) { toast('Choose an image under 400 KB.', true); e.target.value = ''; return; }
    const reader = new FileReader();
    reader.onload = async () => { await saveSettings({ logo: reader.result }); toast('Logo saved'); renderSettings(); };
    reader.readAsDataURL(file);
  });
  $('#logoRemove')?.addEventListener('click', async () => { await saveSettings({ logo: '' }); renderSettings(); });

  $('#sForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target;
    const val = (k) => f[k].value.trim();
    const pct = (k) => Math.min(Math.max(num(f[k].value), 0), 100);
    const patch = {
      companyName: val('companyName'), companyAddress: f.companyAddress.value.trim(),
      companyPhone: val('companyPhone'), companyWhatsapp: val('companyWhatsapp'),
      companyEmail: val('companyEmail'), companyWebsite: val('companyWebsite'),
      logoPosition: val('logoPosition'),
    };
    const q = document.querySelector('#sQuote');
    const qf = (name) => q.querySelector(`[name="${name}"]`);
    patch.quotationTitle = qf('quotationTitle').value.trim() || 'CCTV Quotation';
    patch.quotationSubtitle = qf('quotationSubtitle').value.trim();
    patch.quotationPrefix = qf('quotationPrefix').value.trim() || 'CQ';
    patch.nextNumber = Math.max(1, Math.floor(num(qf('nextQuoteNumber').value)));
    patch.defaultValidity = Math.max(0, Math.floor(num(qf('defaultValidity').value)));
    patch.defaultTaxPercent = pct('defaultTaxPercent');
    patch.defaultDiscountPercent = pct('defaultDiscountPercent');
    patch.terms = qf('terms').value.trim();
    patch.signatureLabels = qf('signatureLabels').value.trim();
    patch.footerText = qf('footerText').value.trim();
    ['showCustomerWhatsapp', 'showCustomerEmail', 'showSpecs'].forEach((k) => {
      patch[k] = document.getElementById('sw_' + k).checked;
    });
    await saveSettings(patch);
    toast('Settings saved');
  });

  $('#pwBtn').addEventListener('click', async () => {
    const cur = $('#pwOld').value;
    const next = $('#pwNew').value;
    if (next.length < 6) return toast('New password needs 6+ characters.', true);
    if ((await hashPassword(cur, s.pinSalt)) !== s.pinHash) return toast('Current password is wrong.', true);
    const salt = randomHex();
    await saveSettings({ pinSalt: salt, pinHash: await hashPassword(next, salt) });
    $('#pwOld').value = ''; $('#pwNew').value = '';
    toast('Password changed');
  });
}

// ---------- Backup, restore and export ----------
function csvCell(v) {
  const s = String(v ?? '');
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

async function renderBackup() {
  const quotes = await db.getAll('quotations');
  app.innerHTML = `
    <h1 class="page-title">Backup and Restore</h1>
    <p class="page-sub">Your data is stored on this phone only. Export a backup regularly and keep it safe (for example, in Google Drive).</p>

    <div class="card-app">
      <h2 class="h6 fw-bold text-navy">Backup</h2>
      <button class="btn btn-navy w-100 mb-2" type="button" id="exportJson"><i class="bi bi-download"></i> Export full backup (.json)</button>
      <button class="btn btn-outline-primary w-100" type="button" id="exportCsv"><i class="bi bi-filetype-csv"></i> Export quotations (.csv, ${quotes.length})</button>
    </div>

    <div class="card-app">
      <h2 class="h6 fw-bold text-navy">Restore</h2>
      <p class="small text-muted mb-2">Restoring replaces all current quotations, customers and products on this phone. Your password stays the same.</p>
      <input class="form-control mb-2" type="file" accept="application/json,.json" id="importFile">
      <button class="btn btn-outline-danger w-100" type="button" id="importBtn" disabled>Restore from file</button>
    </div>

    <div class="card-app">
      <h2 class="h6 fw-bold text-navy">Starter catalogue</h2>
      <p class="small text-muted mb-2">Adds any of the 41 items from your Excel file that are missing. Nothing existing is changed.</p>
      <button class="btn btn-outline-primary w-100" type="button" id="starterBtn">Load starter list</button>
    </div>

    <div class="card-app">
      <h2 class="h6 fw-bold text-navy">Reset</h2>
      <button class="btn btn-outline-danger w-100" type="button" id="resetBtn">Erase all data on this phone</button>
    </div>`;

  $('#exportJson').addEventListener('click', async () => {
    const data = {
      app: 'cctv-quote-app', exportedAt: new Date().toISOString(), version: 1,
      products: await db.getAll('products'),
      customers: await db.getAll('customers'),
      quotations: await db.getAll('quotations'),
      settings: { ...(await getSettings()), pinHash: undefined, pinSalt: undefined },
    };
    download(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }),
      `cctv-quote-backup-${todayISO()}.json`);
    toast('Backup downloaded');
  });

  $('#exportCsv').addEventListener('click', async () => {
    const list = await db.getAll('quotations');
    const head = ['Quotation No', 'Date', 'Status', 'Customer', 'Organization', 'WhatsApp', 'Project', 'Subtotal', 'Discount', 'Tax', 'Grand Total', 'Advance', 'Remaining'];
    const lines = [head.join(',')].concat(list.map((q) => [
      q.number, q.quoteDate, q.status, q.customer?.name, q.customer?.organization, q.customer?.whatsapp, q.customer?.project,
      q.subtotal, q.discountAmount, q.taxAmount, q.grandTotal, q.advance, q.remaining,
    ].map(csvCell).join(',')));
    download(new Blob(['\ufeff' + lines.join('\n')], { type: 'text/csv;charset=utf-8' }), `quotations-${todayISO()}.csv`);
  });

  $('#importFile').addEventListener('change', (e) => { $('#importBtn').disabled = !e.target.files[0]; });

  $('#importBtn').addEventListener('click', async () => {
    const file = $('#importFile').files[0];
    if (!file) return;
    if (!confirm('Replace ALL current data on this phone with this backup?')) return;
    try {
      const data = JSON.parse(await file.text());
      if (data.app !== 'cctv-quote-app' || !Array.isArray(data.quotations)) throw new Error('This is not a valid backup file.');
      const current = await getSettings();
      await db.clear('products'); await db.clear('customers'); await db.clear('quotations');
      await db.putMany('products', data.products || []);
      await db.putMany('customers', data.customers || []);
      await db.putMany('quotations', data.quotations || []);
      const { pinHash, pinSalt, ...rest } = data.settings || {};
      settings = null;
      await db.put('settings', { ...DEFAULT_SETTINGS, ...rest, pinHash: current.pinHash, pinSalt: current.pinSalt, seeded: true, id: 'main' });
      settings = null;
      toast('Backup restored');
      location.hash = '#dashboard';
    } catch (err) {
      toast(err.message || 'Restore failed.', true);
    }
  });

  $('#starterBtn').addEventListener('click', async () => {
    const added = await loadStarterList();
    toast(added ? `Added ${added} items` : 'Starter list is already loaded');
  });

  $('#resetBtn').addEventListener('click', async () => {
    if (!confirm('Erase ALL quotations, customers and products on this phone? Export a backup first.')) return;
    if (!confirm('Really erase everything? This cannot be undone.')) return;
    await eraseAll();
    location.reload();
  });
}

// ---------- Start ----------
document.getElementById('lockBtn').addEventListener('click', () => {
  unlocked = false;
  sessionStorage.removeItem('unlocked');
  route();
});

window.addEventListener('hashchange', route);

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('service-worker.js').catch((err) => console.warn('SW not registered', err));
  });
}

(async function init() {
  try {
    await getSettings();
    await seedIfNeeded();
  } catch (err) {
    console.error(err);
    toast('Could not open local storage on this phone.', true);
  }
  if (!location.hash) history.replaceState(null, '', '#dashboard');
  route();
})();
