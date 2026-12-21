'use strict';
/**
 * Page tests for Invoice & Transaction Management Toolkit v1 (index.html + app.js).
 * Parses the real index.html into a minimal fake DOM, loads invoice.js + app.js
 * in a vm context against it, simulates real user input on all seven tabs,
 * and asserts displayed results match invoice.js vectors V1-V10.
 * Run: node test-page.js  (exit 0 = all pass)
 */
var fs = require('node:fs');
var path = require('node:path');
var vm = require('node:vm');
var assert = require('node:assert/strict');

var DIR = __dirname;
var html = fs.readFileSync(path.join(DIR, 'index.html'), 'utf8');
var appSrc = fs.readFileSync(path.join(DIR, 'app.js'), 'utf8');

var passed = 0, failed = 0;
function t(name, fn) {
  try { fn(); passed++; console.log('PASS ' + name); }
  catch (e) { failed++; console.log('FAIL ' + name + ' — ' + e.message); }
}

/* ---------- minimal fake DOM ---------- */
function El(tag) {
  this.tagName = (tag || 'div').toUpperCase();
  this.children = [];
  this.value = '';
  this.textContent = '';
  this.hidden = false;
  this.checked = false;
  this.selected = false;
  this.className = '';
  this.id = '';
  this.attributes = {};
  this.listeners = {};
  this.parent = null;
}
El.prototype.appendChild = function (c) {
  c.parent = this;
  this.children.push(c);
  if (this.tagName === 'SELECT' && c.selected) this.value = c.value;
  return c;
};
El.prototype.removeChild = function (c) {
  var i = this.children.indexOf(c);
  if (i >= 0) this.children.splice(i, 1);
  return c;
};
El.prototype.addEventListener = function (type, fn) {
  (this.listeners[type] = this.listeners[type] || []).push(fn);
};
El.prototype.dispatch = function (type, ev) {
  (this.listeners[type] || []).forEach(function (fn) { fn(ev || { preventDefault: function () {} }); });
};
El.prototype.setAttribute = function (k, v) { this.attributes[k] = String(v); };
El.prototype.getAttribute = function (k) { return this.attributes[k]; };
Object.defineProperty(El.prototype, 'innerHTML', {
  get: function () { return ''; },
  set: function (v) { if (v === '') this.children = []; }
});
function matches(el, sel) {
  if (sel[0] === '.') return el.className.split(/\s+/).indexOf(sel.slice(1)) !== -1;
  if (sel[0] === '#') return el.id === sel.slice(1);
  var m = sel.match(/^([a-z0-9]+)(?:\[name="([^"]+)"\])?$/);
  if (!m) return false;
  if (el.tagName.toLowerCase() !== m[1]) return false;
  if (m[2] && el.attributes.name !== m[2]) return false;
  return true;
}
El.prototype.querySelectorAll = function (sel) {
  var out = [];
  (function walk(node) {
    node.children.forEach(function (c) {
      if (matches(c, sel)) out.push(c);
      walk(c);
    });
  })(this);
  return out;
};
El.prototype.querySelector = function (sel) {
  return this.querySelectorAll(sel)[0] || null;
};

var VOID = { input: 1, br: 1, hr: 1, meta: 1, link: 1, img: 1 };
function parseHtml(src) {
  var root = new El('document');
  var stack = [root];
  var re = /<(\/?)([a-zA-Z0-9]+)([^>]*)>/g, m;
  while ((m = re.exec(src)) !== null) {
    var closing = m[1] === '/';
    var tag = m[2].toLowerCase();
    var attrs = m[3] || '';
    if (!closing && (tag === 'style' || tag === 'script')) {
      var closeIdx = src.indexOf('</' + tag + '>', re.lastIndex);
      if (closeIdx !== -1) re.lastIndex = closeIdx + ('</' + tag + '>').length;
      continue;
    }
    if (closing) {
      while (stack.length > 1 && stack[stack.length - 1].tagName.toLowerCase() !== tag) stack.pop();
      if (stack.length > 1) stack.pop();
      continue;
    }
    var el = new El(tag);
    var am = /([a-zA-Z-]+)(?:="([^"]*)")?/g, a;
    while ((a = am.exec(attrs)) !== null) {
      var k = a[1], v = a[2] == null ? '' : a[2];
      el.attributes[k] = v;
      if (k === 'id') el.id = v;
      if (k === 'class') el.className = v;
      if (k === 'value') el.value = v;
      if (k === 'checked') el.checked = true;
      if (k === 'selected') el.selected = true;
      if (k === 'hidden') el.hidden = true;
    }
    stack[stack.length - 1].appendChild(el);
    if (!VOID[tag]) stack.push(el);
  }
  return root;
}

var doc = parseHtml(html);
var byId = {};
(function index(node) {
  node.children.forEach(function (c) {
    if (c.id) byId[c.id] = c;
    index(c);
  });
})(doc);
doc.getElementById = function (id) { return byId[id] || null; };
doc.createElement = function (tag) { return new El(tag); };


/* ---------- static HTML checks ---------- */
t('HTML references invoice.js then app.js', function () {
  var ci = html.indexOf('<script src="invoice.js">');
  var ai = html.indexOf('<script src="app.js">');
  assert.ok(ci !== -1 && ai !== -1 && ci < ai, 'script order');
});
t('HTML has robots max-snippet:-1, meta description, FAQPage schema, print CSS, fraud disclaimer', function () {
  assert.ok(html.indexOf('max-snippet:-1') !== -1, 'robots meta');
  assert.ok(html.indexOf('name="description"') !== -1, 'meta description');
  assert.ok(html.indexOf('FAQPage') !== -1, 'FAQ schema');
  assert.ok(html.indexOf('@media print') !== -1, 'print CSS');
  assert.ok(html.indexOf('not proof of fraud') !== -1, 'fraud disclaimer');
});
t('app.js never assigns user data via innerHTML (only clears tbodys)', function () {
  var assigns = appSrc.match(/\.innerHTML\s*=\s*[^;]+/g) || [];
  assert.ok(assigns.length > 0, 'expected tbody clears');
  assigns.forEach(function (a) { assert.equal(a.replace(/\s+/g, ''), ".innerHTML=''", a); });
  assert.ok(appSrc.indexOf('textContent') !== -1, 'textContent used');
});
t('HTML has all ids the page wiring needs', function () {
  ['form-totals', 'tot-qty-1', 'tot-price-1', 'tot-discount-1', 'tot-qty-3', 'tot-price-3', 'tot-discount-3',
   'tot-invoice-discount', 'tot-tax-rate', 'tot-stated-subtotal', 'tot-stated-tax', 'tot-stated-total',
   'totals-result', 'tot-lines', 'tot-r-gross', 'tot-r-linediscount', 'tot-r-taxable', 'tot-r-tax',
   'tot-r-total', 'tot-r-status', 'tot-note', 'totals-error',
   'form-format', 'fmt-number', 'fmt-date', 'fmt-seller', 'fmt-buyer', 'fmt-seller-gstin',
   'fmt-buyer-gstin', 'fmt-items', 'fmt-total', 'fmt-place', 'fmt-require-gstin', 'fmt-require-place',
   'format-result', 'fmt-r-status', 'fmt-r-missing', 'fmt-r-issues', 'fmt-note', 'format-error',
   'form-duplicates', 'dup-number-1', 'dup-buyer-1', 'dup-date-1', 'dup-total-1',
   'dup-number-5', 'dup-buyer-5', 'dup-date-5', 'dup-total-5',
   'duplicates-result', 'dup-lines', 'dup-r-count', 'dup-r-status', 'dup-note', 'duplicates-error',
   'form-numbering', 'num-value-1', 'num-value-6', 'numbering-result', 'num-lines',
   'num-r-gaps', 'num-r-duplicates', 'num-note', 'numbering-error',
   'form-aging', 'age-asof', 'age-number-1', 'age-due-1', 'age-total-1', 'age-paid-1',
   'age-number-5', 'age-due-5', 'age-total-5', 'age-paid-5', 'aging-result', 'age-lines',
   'age-r-notdue', 'age-r-1to30', 'age-r-31to60', 'age-r-61to90', 'age-r-over90',
   'age-r-outstanding', 'age-r-overdue', 'age-note', 'aging-error',
   'form-credit', 'cn-invoice-total', 'cn-number-1', 'cn-amount-1', 'cn-number-3', 'cn-amount-3',
   'credit-result', 'cn-r-total', 'cn-r-remaining', 'cn-r-status', 'cn-r-duplicates', 'cn-note', 'credit-error',
   'form-tax', 'tax-taxable', 'tax-rate', 'tax-seller-state', 'tax-place-state',
   'tax-cgst', 'tax-sgst', 'tax-igst', 'tax-result', 'tax-r-kind', 'tax-r-tax',
   'tax-r-cgst', 'tax-r-sgst', 'tax-r-igst', 'tax-r-status', 'tax-note', 'tax-error',
   'form-spike', 'spk-multiple', 'spk-date-1', 'spk-count-1', 'spk-date-6', 'spk-count-6',
   'spike-result', 'spk-lines', 'spk-r-total', 'spk-r-average', 'spk-r-limit', 'spk-r-spikes',
   'spk-note', 'spike-error',
   'form-fraud', 'frd-threshold', 'frd-number-1', 'frd-buyer-1', 'frd-total-1',
   'frd-number-6', 'frd-buyer-6', 'frd-total-6', 'fraud-result', 'frd-lines',
   'frd-r-flagged', 'frd-note', 'fraud-error',
   'form-analytics', 'anl-asof', 'anl-number-1', 'anl-date-1', 'anl-due-1', 'anl-total-1',
   'anl-paid-1', 'anl-paid-date-1', 'anl-number-4', 'anl-date-4', 'anl-due-4', 'anl-total-4',
   'anl-paid-4', 'anl-paid-date-4', 'analytics-result', 'anl-r-billed', 'anl-r-collected',
   'anl-r-outstanding', 'anl-r-collection', 'anl-r-overdue', 'anl-r-average', 'anl-r-days',
   'anl-r-score', 'anl-r-band', 'anl-note', 'analytics-error',
   'tab-totals', 'tab-duplicates', 'tab-aging', 'tab-credit', 'tab-spike', 'tab-fraud', 'tab-analytics',
   'panel-totals', 'panel-duplicates', 'panel-aging', 'panel-credit', 'panel-spike', 'panel-fraud', 'panel-analytics'
  ].forEach(function (id) { assert.ok(byId[id], 'missing id: ' + id); });
});

/* ---------- pure compute tests (node require) ---------- */
var app = require('./app.js');
t('P1 computeTotals V1: taxable 9500 tax 1710 total 11210 valid; bad stated flagged; blank row ignored', function () {
  var r = app.computeTotals([
    { qtyRaw: '10', priceRaw: '1000', discountRaw: '10' },
    { qtyRaw: '5', priceRaw: '200', discountRaw: '0' },
    { qtyRaw: '', priceRaw: '', discountRaw: '' }
  ], { discount: '500', taxRate: '18', statedSubtotal: '9500', statedTax: '1710', statedTotal: '11210' });
  assert.equal(r.grossSubtotal, 11000); assert.equal(r.taxableAmount, 9500);
  assert.equal(r.taxAmount, 1710); assert.equal(r.total, 11210); assert.equal(r.valid, true);
  var bad = app.computeTotals([{ qtyRaw: '1', priceRaw: '10000', discountRaw: '' }],
    { discount: '', taxRate: '18', statedSubtotal: '', statedTax: '', statedTotal: '11000' });
  assert.equal(bad.valid, false); assert.equal(bad.mismatches[0].difference, -800);
});
t('P2 computeFormat V2: compliant; missing + bad GSTIN flagged', function () {
  var ok = app.computeFormat({ number: 'INV-1', date: '2026-12-01', sellerName: 'VQ',
    sellerGstin: '27ABCDE1234F1Z5', buyerName: 'Buyer', buyerGstin: '', itemsCount: '1',
    total: '11800', placeOfSupply: '27', requireGstin: true, requirePlaceOfSupply: true });
  assert.equal(ok.compliant, true);
  var bad = app.computeFormat({ number: '', date: '2026-02-30', sellerName: 'VQ',
    sellerGstin: '27ABC', buyerName: '', buyerGstin: '', itemsCount: '0',
    total: '', placeOfSupply: '', requireGstin: true, requirePlaceOfSupply: false });
  assert.equal(bad.compliant, false);
  assert.deepEqual(bad.missing, ['number', 'buyerName', 'items', 'total']);
  assert.equal(bad.issues.length, 2);
});
t('P3 computeDuplicates V3 + computeNumbering V6', function () {
  var r = app.computeDuplicates([
    { number: 'INV-1', buyer: 'Acme', date: '2026-12-01', totalRaw: '10000' },
    { number: 'INV-1', buyer: 'Other', date: '2026-12-02', totalRaw: '5000' },
    { number: 'INV-2', buyer: 'Beta', date: '2026-12-03', totalRaw: '7000' },
    { number: 'INV-3', buyer: 'beta', date: '2026-12-03', totalRaw: '7000' },
    { number: '', buyer: '', date: '', totalRaw: '' }
  ]);
  assert.deepEqual(r.duplicateNumbers, [{ number: 'INV-1', count: 2 }]);
  assert.deepEqual(r.suspectGroups[0].numbers, ['INV-2', 'INV-3']);
  assert.equal(r.clean, false);
  var n = app.computeNumbering(['INV-001', 'INV-002', 'INV-004', 'INV-004', 'INV-007', '']);
  assert.deepEqual(n.groups[0].gaps, [3, 5, 6]);
  assert.deepEqual(n.groups[0].duplicates, [4]);
});
t('P4 computeAging V4: outstanding 17000, overdue 7000 (41.18%)', function () {
  var r = app.computeAging([
    { number: 'A', dueDate: '2026-12-25', totalRaw: '10000', paidRaw: '0' },
    { number: 'B', dueDate: '2026-11-20', totalRaw: '5000', paidRaw: '1000' },
    { number: 'C', dueDate: '2026-09-01', totalRaw: '3000', paidRaw: '0' },
    { number: 'D', dueDate: '2026-11-01', totalRaw: '2000', paidRaw: '2000' }
  ], '2026-12-20');
  assert.equal(r.outstanding, 17000); assert.equal(r.overdueAmount, 7000);
  assert.equal(r.overduePct, 41.18); assert.equal(r.buckets.over90, 3000);
});
t('P5 computeCredit V5 + computeTax V7 (intra, inter, wrong split)', function () {
  var r = app.computeCredit([
    { number: 'CN-1', amountRaw: '2000' }, { number: 'CN-2', amountRaw: '1500' },
    { number: '', amountRaw: '' }
  ], '10000');
  assert.equal(r.totalCredit, 3500); assert.equal(r.remaining, 6500);
  var intra = app.computeTax({ taxable: '10000', taxRate: '18', sellerState: '27', placeState: '27', cgst: '900', sgst: '900', igst: '0' });
  assert.equal(intra.intraState, true); assert.equal(intra.valid, true);
  var inter = app.computeTax({ taxable: '10000', taxRate: '18', sellerState: '27', placeState: '29', cgst: '', sgst: '', igst: '1800' });
  assert.equal(inter.expected.igst, 1800); assert.equal(inter.valid, true);
  var bad = app.computeTax({ taxable: '10000', taxRate: '18', sellerState: '27', placeState: '27', cgst: '1800', sgst: '0', igst: '0' });
  assert.equal(bad.valid, false); assert.equal(bad.mismatches.length, 2);
});
t('P6 computeSpike V8: avg 16.4, limit 32.8, one spike at 2.44x', function () {
  var r = app.computeSpike([
    { date: '2026-12-01', countRaw: '10' }, { date: '2026-12-02', countRaw: '12' },
    { date: '2026-12-03', countRaw: '11' }, { date: '2026-12-04', countRaw: '40' },
    { date: '2026-12-05', countRaw: '9' }, { date: '', countRaw: '' }
  ], '2');
  assert.equal(r.totalInvoices, 82); assert.equal(r.averagePerDay, 16.4);
  assert.equal(r.spikeLimit, 32.8); assert.equal(r.spikes[0].multipleOfAverage, 2.44);
});
t('P7 computeFraud V9: 4 flagged with expected indicator kinds', function () {
  var r = app.computeFraud([
    { number: 'A', buyer: 'Acme', totalRaw: '50000' },
    { number: 'B', buyer: 'Beta', totalRaw: '47500' },
    { number: 'C', buyer: 'Gamma', totalRaw: '12345' },
    { number: 'D', buyer: 'Gamma', totalRaw: '12345' },
    { number: 'E', buyer: 'Delta', totalRaw: '7777' }
  ], '50000');
  assert.equal(r.flaggedCount, 4);
  assert.deepEqual(r.flagged[0].flags, ['round-amount']);
  assert.deepEqual(r.flagged[1].flags, ['just-below-approval-threshold']);
  assert.deepEqual(r.flagged[2].flags, ['repeated-buyer-amount']);
  assert.ok(r.note.indexOf('not proof of fraud') !== -1);
});
t('P8 computeAnalytics V10: billed 40000, collected 37.5%, score 38.5 At risk', function () {
  var r = app.computeAnalytics([
    { number: '1', date: '2026-11-01', dueDate: '2026-11-15', totalRaw: '10000', paidRaw: '10000', paidDate: '2026-11-11' },
    { number: '2', date: '2026-11-01', dueDate: '2026-12-01', totalRaw: '20000', paidRaw: '5000', paidDate: '' },
    { number: '3', date: '2026-12-01', dueDate: '2026-12-25', totalRaw: '10000', paidRaw: '0', paidDate: '' }
  ], '2026-12-20');
  assert.equal(r.totalBilled, 40000); assert.equal(r.collectionRatePct, 37.5);
  assert.equal(r.healthScore, 38.5); assert.equal(r.band, 'At risk');
  assert.equal(r.averageDaysToPay, 10);
});
t('P9 error cases: zero qty, bad state code, negative count, paid>total all throw', function () {
  assert.throws(function () { app.computeTotals([{ qtyRaw: '0', priceRaw: '100', discountRaw: '' }], { discount: '', taxRate: '', statedSubtotal: '', statedTax: '', statedTotal: '' }); });
  assert.throws(function () { app.computeTax({ taxable: '1000', taxRate: '18', sellerState: 'MH', placeState: '27', cgst: '', sgst: '', igst: '' }); });
  assert.throws(function () { app.computeSpike([{ date: '2026-12-01', countRaw: '-1' }], '2'); });
  assert.throws(function () { app.computeAging([{ number: 'A', dueDate: '2026-12-01', totalRaw: '1000', paidRaw: '1001' }], '2026-12-20'); });
  assert.throws(function () { app.computeNumbering(['INV-ABC']); });
});
t('P10 FAQ worked-example numbers match computed values', function () {
  // Totals FAQ: 11,000 / 9,500 / 1,710 / 11,210 ; Aging FAQ: 17,000 / 7,000 / 41.18
  // Analytics FAQ: 40,000 / 15,000 / 37.5 / 38.5 — all asserted in P1/P4/P8 above.
  ['11,210', '9,500', '1,710', '17,000', '7,000', '41.18', '40,000', '15,000', '37.5', '38.5']
    .forEach(function (s) { assert.ok(html.indexOf(s) !== -1, 'FAQ missing ' + s); });
});

/* ---------- DOM simulation (vm + fake DOM, page defaults) ---------- */
var sandbox = { document: doc, console: console };
sandbox.globalThis = sandbox;
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(path.join(DIR, 'invoice.js'), 'utf8'), sandbox, { filename: 'invoice.js' });
vm.runInContext(fs.readFileSync(path.join(DIR, 'app.js'), 'utf8'), sandbox, { filename: 'app.js' });

function cellText(tbody, row, col) { return tbody.children[row].children[col].textContent; }

t('D1 totals defaults display V1: taxable 9,500 tax 1,710 total 11,210 match', function () {
  byId['form-totals'].dispatch('submit');
  assert.equal(byId['totals-result'].hidden, false);
  assert.equal(byId['tot-lines'].children.length, 2);
  assert.equal(byId['tot-r-taxable'].textContent, '₹9,500.00');
  assert.equal(byId['tot-r-tax'].textContent, '₹1,710.00');
  assert.equal(byId['tot-r-total'].textContent, '₹11,210.00');
  assert.equal(byId['tot-r-status'].textContent, 'Stated figures match');
});
t('D2 format defaults display V2: compliant, nothing missing', function () {
  byId['form-format'].dispatch('submit');
  assert.equal(byId['format-result'].hidden, false);
  assert.equal(byId['fmt-r-status'].textContent, 'Compliant');
  assert.equal(byId['fmt-r-missing'].textContent, 'None');
  assert.equal(byId['fmt-r-issues'].textContent, 'None');
});
t('D3 duplicates + numbering defaults display V3/V6', function () {
  byId['form-duplicates'].dispatch('submit');
  assert.equal(byId['duplicates-result'].hidden, false);
  assert.equal(byId['dup-lines'].children.length, 2);
  assert.equal(cellText(byId['dup-lines'], 0, 0), 'INV-1');
  assert.equal(byId['dup-r-count'].textContent, '4');
  byId['form-numbering'].dispatch('submit');
  assert.equal(byId['numbering-result'].hidden, false);
  assert.equal(cellText(byId['num-lines'], 0, 2), '3, 5, 6');
  assert.equal(byId['num-r-gaps'].textContent, '3');
  assert.equal(byId['num-r-duplicates'].textContent, '1');
});
t('D4 aging defaults display V4: outstanding 17,000, overdue 7,000 (41.18%)', function () {
  byId['form-aging'].dispatch('submit');
  assert.equal(byId['aging-result'].hidden, false);
  assert.equal(byId['age-lines'].children.length, 4);
  assert.equal(byId['age-r-outstanding'].textContent, '₹17,000.00');
  assert.equal(byId['age-r-overdue'].textContent, '₹7,000.00 (41.18%)');
  assert.equal(byId['age-r-over90'].textContent, '₹3,000.00');
});
t('D5 credit + tax defaults display V5/V7', function () {
  byId['form-credit'].dispatch('submit');
  assert.equal(byId['credit-result'].hidden, false);
  assert.equal(byId['cn-r-total'].textContent, '₹3,500.00');
  assert.equal(byId['cn-r-remaining'].textContent, '₹6,500.00');
  byId['form-tax'].dispatch('submit');
  assert.equal(byId['tax-result'].hidden, false);
  assert.equal(byId['tax-r-kind'].textContent, 'Intra-state (CGST + SGST)');
  assert.equal(byId['tax-r-cgst'].textContent, '₹900.00');
  assert.equal(byId['tax-r-status'].textContent, 'Split is correct');
});
t('D6 spike defaults display V8: avg 16.4, limit 32.8, 1 spike day', function () {
  byId['form-spike'].dispatch('submit');
  assert.equal(byId['spike-result'].hidden, false);
  assert.equal(byId['spk-lines'].children.length, 1);
  assert.equal(cellText(byId['spk-lines'], 0, 0), '2026-12-04');
  assert.equal(byId['spk-r-average'].textContent, '16.4');
  assert.equal(byId['spk-r-limit'].textContent, '32.8');
  assert.equal(byId['spk-r-spikes'].textContent, '1');
});
t('D7 fraud defaults display V9: 4 of 5 flagged, disclaimer in note', function () {
  byId['form-fraud'].dispatch('submit');
  assert.equal(byId['fraud-result'].hidden, false);
  assert.equal(byId['frd-lines'].children.length, 4);
  assert.equal(byId['frd-r-flagged'].textContent, '4 of 5');
  assert.ok(cellText(byId['frd-lines'], 1, 3).indexOf('Just below approval threshold') !== -1);
  assert.ok(byId['frd-note'].textContent.indexOf('not proof of fraud') !== -1);
});
t('D8 analytics defaults display V10: 38.5 At risk, collection 37.50%', function () {
  byId['form-analytics'].dispatch('submit');
  assert.equal(byId['analytics-result'].hidden, false);
  assert.equal(byId['anl-r-billed'].textContent, '₹40,000.00');
  assert.equal(byId['anl-r-collection'].textContent, '37.50%');
  assert.equal(byId['anl-r-score'].textContent, '38.5');
  assert.equal(byId['anl-r-band'].textContent, 'At risk');
});
t('D9 tab switching shows one panel at a time', function () {
  byId['tab-analytics'].dispatch('click');
  assert.equal(byId['panel-analytics'].hidden, false);
  assert.equal(byId['panel-totals'].hidden, true);
  assert.equal(byId['tab-analytics'].getAttribute('aria-selected'), 'true');
  byId['tab-totals'].dispatch('click');
  assert.equal(byId['panel-totals'].hidden, false);
  assert.equal(byId['panel-analytics'].hidden, true);
});
t('D10 invalid input shows error and hides result (zero qty), then recovers', function () {
  byId['tot-qty-3'].value = '0'; byId['tot-price-3'].value = '100';
  byId['form-totals'].dispatch('submit');
  assert.equal(byId['totals-result'].hidden, true);
  assert.equal(byId['totals-error'].hidden, false);
  assert.ok(byId['totals-error'].textContent.indexOf('qty') !== -1);
  byId['tot-qty-3'].value = ''; byId['tot-price-3'].value = '';
  byId['form-totals'].dispatch('submit');
  assert.equal(byId['totals-result'].hidden, false);
  assert.equal(byId['totals-error'].hidden, true);
});

console.log('\n' + passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
