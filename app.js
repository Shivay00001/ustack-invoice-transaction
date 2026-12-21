'use strict';
/**
 * Invoice & Transaction Management Toolkit v1 — page wiring for index.html.
 * All math lives in invoice.js (module.exports in node;
 * globalThis.Invoice in the browser). The compute* functions below are
 * pure and unit-testable; the DOM binding at the bottom is a thin layer.
 * User-typed labels are only ever set via textContent (never innerHTML).
 */
(function () {
  var I = (typeof require === 'function' && typeof module !== 'undefined')
    ? require('./invoice.js')
    : globalThis.Invoice;

  function inr(n) {
    return '\u20B9' + Number(n).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
  function pct(n) {
    return n === null || n === undefined ? '—' : Number(n).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + '%';
  }
  function numText(n) {
    return n === null || n === undefined ? '—' : Number(n).toLocaleString('en-IN', { maximumFractionDigits: 2 });
  }
  function blank(v) { return v === '' || v === null || v === undefined; }
  function numOr0(raw) { return blank(raw) ? 0 : parseFloat(raw); }
  function numOrNaN(raw) { return blank(raw) ? NaN : parseFloat(raw); }

  /** Totals tab: item rows [{qtyRaw, priceRaw, discountRaw}] — blank rows ignored;
   *  blank stated figures are simply not checked. */
  function computeTotals(rows, v) {
    var items = [];
    (rows || []).forEach(function (row) {
      if (blank(row.qtyRaw) && blank(row.priceRaw) && blank(row.discountRaw)) return;
      items.push({ qty: numOrNaN(row.qtyRaw), unitPrice: numOrNaN(row.priceRaw), discountPct: numOr0(row.discountRaw) });
    });
    var input = { items: items, discountAmount: numOr0(v.discount), taxRatePct: numOr0(v.taxRate) };
    if (!blank(v.statedSubtotal)) input.statedSubtotal = parseFloat(v.statedSubtotal);
    if (!blank(v.statedTax)) input.statedTax = parseFloat(v.statedTax);
    if (!blank(v.statedTotal)) input.statedTotal = parseFloat(v.statedTotal);
    return I.invoiceTotalsCheck(input);
  }

  /** Format tab: raw fields; itemsCount builds that many line items. */
  function computeFormat(v) {
    var count = blank(v.itemsCount) ? 0 : parseFloat(v.itemsCount);
    if (!Number.isInteger(count) || count < 0) throw new Error('items count must be a non-negative whole number');
    var items = [];
    for (var i = 0; i < count; i++) items.push({});
    var input = {
      number: v.number || '', date: v.date || '', sellerName: v.sellerName || '',
      buyerName: v.buyerName || '', sellerGstin: v.sellerGstin || '',
      buyerGstin: v.buyerGstin || '', items: items,
      placeOfSupply: v.placeOfSupply || '',
      requireGstin: !!v.requireGstin, requirePlaceOfSupply: !!v.requirePlaceOfSupply
    };
    if (!blank(v.total)) input.total = parseFloat(v.total);
    return I.invoiceFormatCheck(input);
  }

  /** Duplicates tab: rows [{number, buyer, date, totalRaw}] — blank rows ignored. */
  function computeDuplicates(rows) {
    var invoices = [];
    (rows || []).forEach(function (row) {
      if (blank(row.number) && blank(row.buyer) && blank(row.date) && blank(row.totalRaw)) return;
      invoices.push({ number: row.number || '', buyer: row.buyer || '', date: row.date || '', total: numOrNaN(row.totalRaw) });
    });
    return I.duplicateInvoices(invoices);
  }

  /** Numbering tab: raw invoice-number strings — blanks ignored. */
  function computeNumbering(numbers) {
    return I.numberingGaps((numbers || []).filter(function (n) { return !blank(n); }));
  }

  /** Aging tab: rows [{number, dueDate, totalRaw, paidRaw}] — blank rows ignored. */
  function computeAging(rows, asOf) {
    var invoices = [];
    (rows || []).forEach(function (row) {
      if (blank(row.number) && blank(row.dueDate) && blank(row.totalRaw) && blank(row.paidRaw)) return;
      invoices.push({ number: row.number || '', dueDate: row.dueDate || '', total: numOrNaN(row.totalRaw), paidAmount: numOr0(row.paidRaw) });
    });
    return I.invoiceAging(invoices, asOf);
  }

  /** Credit-notes tab: rows [{number, amountRaw}] — blank rows ignored. */
  function computeCredit(rows, invoiceTotalRaw) {
    var notes = [];
    (rows || []).forEach(function (row) {
      if (blank(row.number) && blank(row.amountRaw)) return;
      notes.push({ number: row.number || '', amount: numOrNaN(row.amountRaw) });
    });
    return I.creditNoteCheck({ invoiceTotal: parseFloat(invoiceTotalRaw), creditNotes: notes });
  }

  /** Tax-split tab: raw fields; blank stated heads count as 0. */
  function computeTax(v) {
    return I.taxSplitCheck({
      taxableAmount: parseFloat(v.taxable), taxRatePct: parseFloat(v.taxRate),
      sellerStateCode: v.sellerState || '', placeOfSupplyStateCode: v.placeState || '',
      cgst: numOr0(v.cgst), sgst: numOr0(v.sgst), igst: numOr0(v.igst)
    });
  }

  /** Volume-spike tab: rows [{date, countRaw}] — blank rows ignored. */
  function computeSpike(rows, multipleRaw) {
    var daily = [];
    (rows || []).forEach(function (row) {
      if (blank(row.date) && blank(row.countRaw)) return;
      daily.push({ date: row.date || '', count: numOrNaN(row.countRaw) });
    });
    return I.volumeSpike(daily, blank(multipleRaw) ? undefined : parseFloat(multipleRaw));
  }

  /** Fraud-indicators tab: rows [{number, buyer, totalRaw}] — blank rows ignored.
   *  Flags are review indicators only, never proof of fraud. */
  function computeFraud(rows, thresholdRaw) {
    var invoices = [];
    (rows || []).forEach(function (row) {
      if (blank(row.number) && blank(row.buyer) && blank(row.totalRaw)) return;
      invoices.push({ number: row.number || '', buyer: row.buyer || '', total: numOrNaN(row.totalRaw) });
    });
    return I.fraudIndicators(invoices, parseFloat(thresholdRaw));
  }

  /** Analytics tab: rows [{number, date, dueDate, totalRaw, paidRaw, paidDate}]
   *  — blank rows ignored; blank paid date means not (fully) paid on a date. */
  function computeAnalytics(rows, asOf) {
    var invoices = [];
    (rows || []).forEach(function (row) {
      if (blank(row.number) && blank(row.date) && blank(row.dueDate) && blank(row.totalRaw)) return;
      var inv = { number: row.number || '', date: row.date || '', dueDate: row.dueDate || '',
        total: numOrNaN(row.totalRaw), paidAmount: numOr0(row.paidRaw) };
      if (!blank(row.paidDate)) inv.paidDate = row.paidDate;
      invoices.push(inv);
    });
    return I.invoiceAnalytics(invoices, asOf);
  }

  // ---- DOM binding (browser only) ----
  if (typeof document !== 'undefined') {
    var doc = document;
    function $(id) { return doc.getElementById(id); }
    function showError(id, msg) {
      var el = $(id);
      if (msg) { el.textContent = msg; el.hidden = false; } else { el.hidden = true; el.textContent = ''; }
    }
    function val(id) { return $(id).value; }
    function addCells(tbody, cells, isTotal) {
      var tr = doc.createElement('tr');
      if (isTotal) tr.className = 'total-row';
      cells.forEach(function (text, i) {
        var cell = doc.createElement(i === 0 ? 'th' : 'td');
        cell.textContent = text;
        tr.appendChild(cell);
      });
      tbody.appendChild(tr);
    }
    function wire(formId, resultId, errorId, run) {
      $(formId).addEventListener('submit', function (ev) {
        ev.preventDefault();
        showError(errorId, null);
        try {
          run();
          $(resultId).hidden = false;
        } catch (e) {
          $(resultId).hidden = true;
          showError(errorId, e.message);
        }
      });
    }

    var PANELS = ['panel-totals', 'panel-duplicates', 'panel-aging', 'panel-credit', 'panel-spike', 'panel-fraud', 'panel-analytics'];
    var tabBtns = doc.querySelectorAll('.tab-btn');
    function selectTab(panelId) {
      tabBtns.forEach(function (b) {
        b.setAttribute('aria-selected', b.getAttribute('data-tab') === panelId ? 'true' : 'false');
      });
      PANELS.forEach(function (id) { $(id).hidden = (id !== panelId); });
    }
    tabBtns.forEach(function (b) {
      b.addEventListener('click', function () { selectTab(b.getAttribute('data-tab')); });
    });

    // --- Totals tab ---
    wire('form-totals', 'totals-result', 'totals-error', function () {
      var rows = [];
      for (var i = 1; i <= 3; i++) {
        rows.push({ qtyRaw: val('tot-qty-' + i), priceRaw: val('tot-price-' + i), discountRaw: val('tot-discount-' + i) });
      }
      var r = computeTotals(rows, {
        discount: val('tot-invoice-discount'), taxRate: val('tot-tax-rate'),
        statedSubtotal: val('tot-stated-subtotal'), statedTax: val('tot-stated-tax'), statedTotal: val('tot-stated-total')
      });
      var tbody = $('tot-lines');
      tbody.innerHTML = '';
      r.lines.forEach(function (l, idx) {
        addCells(tbody, ['Line ' + (idx + 1), numText(l.qty), inr(l.unitPrice), inr(l.gross), inr(l.discount), inr(l.net)], false);
      });
      $('tot-r-gross').textContent = inr(r.grossSubtotal);
      $('tot-r-linediscount').textContent = inr(r.lineDiscount);
      $('tot-r-taxable').textContent = inr(r.taxableAmount);
      $('tot-r-tax').textContent = inr(r.taxAmount);
      $('tot-r-total').textContent = inr(r.total);
      $('tot-r-status').textContent = r.valid ? 'Stated figures match' : 'Mismatch found';
      $('tot-note').textContent = r.valid
        ? 'Every stated figure matches the recomputed invoice. Total payable is ' + inr(r.total) + '.'
        : r.mismatches.map(function (m) {
            return m.field + ' is stated as ' + inr(m.stated) + ' but should be ' + inr(m.expected) +
              ' (difference ' + inr(m.difference) + ')';
          }).join('; ') + '. Fix the invoice before sending it.';
    });

    // --- Format tab ---
    wire('form-format', 'format-result', 'format-error', function () {
      var r = computeFormat({
        number: val('fmt-number'), date: val('fmt-date'), sellerName: val('fmt-seller'),
        buyerName: val('fmt-buyer'), sellerGstin: val('fmt-seller-gstin'),
        buyerGstin: val('fmt-buyer-gstin'), itemsCount: val('fmt-items'),
        total: val('fmt-total'), placeOfSupply: val('fmt-place'),
        requireGstin: $('fmt-require-gstin').checked,
        requirePlaceOfSupply: $('fmt-require-place').checked
      });
      $('fmt-r-status').textContent = r.compliant ? 'Compliant' : 'Not compliant';
      $('fmt-r-missing').textContent = r.missing.length ? r.missing.join(', ') : 'None';
      $('fmt-r-issues').textContent = r.issues.length ? r.issues.join('; ') : 'None';
      $('fmt-note').textContent = r.compliant
        ? 'All required fields are present and every format check passes. GSTIN is checked for format only — not against the GST portal.'
        : 'Fix the missing fields and format issues above, then check again. GSTIN is checked for format only — not against the GST portal.';
    });

    // --- Duplicates tab ---
    wire('form-duplicates', 'duplicates-result', 'duplicates-error', function () {
      var rows = [];
      for (var i = 1; i <= 5; i++) {
        rows.push({ number: val('dup-number-' + i), buyer: val('dup-buyer-' + i), date: val('dup-date-' + i), totalRaw: val('dup-total-' + i) });
      }
      var r = computeDuplicates(rows);
      var tbody = $('dup-lines');
      tbody.innerHTML = '';
      r.duplicateNumbers.forEach(function (d) {
        addCells(tbody, [d.number, 'Duplicate number', String(d.count) + ' times'], false);
      });
      r.suspectGroups.forEach(function (g) {
        addCells(tbody, [g.numbers.join(', '), 'Same buyer + date + total (' + g.buyer + ', ' + g.date + ')', inr(g.total)], false);
      });
      $('dup-r-count').textContent = String(r.invoiceCount);
      $('dup-r-status').textContent = r.clean ? 'No duplicates found' : 'Review needed';
      $('dup-note').textContent = r.clean
        ? 'No duplicate numbers and no suspect same-buyer, same-date, same-total groups in ' + r.invoiceCount + ' invoice(s).'
        : 'Duplicate numbers usually mean a reprint or a double entry; suspect groups may be the same sale billed twice. Confirm before collecting or filing.';
    });

    // --- Numbering tab ---
    wire('form-numbering', 'numbering-result', 'numbering-error', function () {
      var numbers = [];
      for (var i = 1; i <= 6; i++) numbers.push(val('num-value-' + i));
      var r = computeNumbering(numbers);
      var tbody = $('num-lines');
      tbody.innerHTML = '';
      r.groups.forEach(function (g) {
        addCells(tbody, [g.prefix || '(no prefix)', String(g.min) + '–' + String(g.max),
          g.gaps.length ? g.gaps.join(', ') : 'None',
          g.duplicates.length ? g.duplicates.join(', ') : 'None'], false);
      });
      $('num-r-gaps').textContent = String(r.totalGaps);
      $('num-r-duplicates').textContent = String(r.totalDuplicates);
      $('num-note').textContent = (r.totalGaps === 0 && r.totalDuplicates === 0)
        ? 'The sequence is complete with no gaps or duplicates.'
        : 'Gaps in a GST invoice series need an explanation on record (cancelled, spoiled, or never issued); duplicates need correcting before filing.';
    });

    // --- Aging tab ---
    wire('form-aging', 'aging-result', 'aging-error', function () {
      var rows = [];
      for (var i = 1; i <= 5; i++) {
        rows.push({ number: val('age-number-' + i), dueDate: val('age-due-' + i), totalRaw: val('age-total-' + i), paidRaw: val('age-paid-' + i) });
      }
      var r = computeAging(rows, val('age-asof'));
      var labels = { notDue: 'Not due', days1to30: '1–30 days', days31to60: '31–60 days', days61to90: '61–90 days', over90: 'Over 90 days', paid: 'Paid' };
      var tbody = $('age-lines');
      tbody.innerHTML = '';
      r.rows.forEach(function (row) {
        addCells(tbody, [row.number, inr(row.outstanding), String(row.daysOverdue), labels[row.bucket]], false);
      });
      $('age-r-notdue').textContent = inr(r.buckets.notDue);
      $('age-r-1to30').textContent = inr(r.buckets.days1to30);
      $('age-r-31to60').textContent = inr(r.buckets.days31to60);
      $('age-r-61to90').textContent = inr(r.buckets.days61to90);
      $('age-r-over90').textContent = inr(r.buckets.over90);
      $('age-r-outstanding').textContent = inr(r.outstanding);
      $('age-r-overdue').textContent = inr(r.overdueAmount) + ' (' + pct(r.overduePct) + ')';
      $('age-note').textContent = r.overdueAmount === 0
        ? 'Nothing is overdue. ' + inr(r.outstanding) + ' is outstanding but not yet due.'
        : inr(r.overdueAmount) + ' (' + pct(r.overduePct) + ' of outstanding) is past its due date — chase the oldest bucket first; money over 90 days is the hardest to recover.';
    });

    // --- Credit notes tab ---
    wire('form-credit', 'credit-result', 'credit-error', function () {
      var rows = [];
      for (var i = 1; i <= 3; i++) {
        rows.push({ number: val('cn-number-' + i), amountRaw: val('cn-amount-' + i) });
      }
      var r = computeCredit(rows, val('cn-invoice-total'));
      $('cn-r-total').textContent = inr(r.totalCredit);
      $('cn-r-remaining').textContent = inr(r.remaining);
      $('cn-r-status').textContent = r.overCredited ? 'Over-credited by ' + inr(r.excess) : 'Within invoice value';
      $('cn-r-duplicates').textContent = r.duplicateNumbers.length ? r.duplicateNumbers.join(', ') : 'None';
      $('cn-note').textContent = r.overCredited
        ? 'Credit notes exceed the invoice by ' + inr(r.excess) + ' — that excess cannot be adjusted against this invoice. Reverse or re-issue the extra credit.'
        : inr(r.remaining) + ' of the invoice is still collectible after ' + r.creditNoteCount + ' credit note(s).';
    });

    // --- Tax split tab ---
    wire('form-tax', 'tax-result', 'tax-error', function () {
      var r = computeTax({
        taxable: val('tax-taxable'), taxRate: val('tax-rate'),
        sellerState: val('tax-seller-state'), placeState: val('tax-place-state'),
        cgst: val('tax-cgst'), sgst: val('tax-sgst'), igst: val('tax-igst')
      });
      $('tax-r-kind').textContent = r.intraState ? 'Intra-state (CGST + SGST)' : 'Inter-state (IGST)';
      $('tax-r-tax').textContent = inr(r.taxAmount);
      $('tax-r-cgst').textContent = inr(r.expected.cgst);
      $('tax-r-sgst').textContent = inr(r.expected.sgst);
      $('tax-r-igst').textContent = inr(r.expected.igst);
      $('tax-r-status').textContent = r.valid ? 'Split is correct' : 'Split mismatch';
      $('tax-note').textContent = r.valid
        ? 'The stated CGST/SGST/IGST split matches the place-of-supply rule.'
        : r.mismatches.map(function (m) {
            return m.field.toUpperCase() + ' is stated as ' + inr(m.stated) + ' but should be ' + inr(m.expected);
          }).join('; ') + '. A wrong head blocks the buyer\'s input credit — fix it with a revised invoice.';
    });

    // --- Volume spike tab ---
    wire('form-spike', 'spike-result', 'spike-error', function () {
      var rows = [];
      for (var i = 1; i <= 6; i++) {
        rows.push({ date: val('spk-date-' + i), countRaw: val('spk-count-' + i) });
      }
      var r = computeSpike(rows, val('spk-multiple'));
      var tbody = $('spk-lines');
      tbody.innerHTML = '';
      r.spikes.forEach(function (s) {
        addCells(tbody, [s.date, String(s.count), numText(s.multipleOfAverage) + '× average'], false);
      });
      $('spk-r-total').textContent = String(r.totalInvoices);
      $('spk-r-average').textContent = numText(r.averagePerDay);
      $('spk-r-limit').textContent = numText(r.spikeLimit);
      $('spk-r-spikes').textContent = String(r.spikes.length);
      $('spk-note').textContent = r.spikes.length === 0
        ? 'No day exceeded ' + numText(r.thresholdMultiple) + '× the daily average (' + numText(r.spikeLimit) + ' invoices). Volume looks steady.'
        : r.spikes.length + ' day(s) exceeded ' + numText(r.thresholdMultiple) + '× the daily average. A spike can be a genuine sale day, a backlog cleared at once, or back-dated billing — check the reason before filing.';
    });

    // --- Fraud indicators tab ---
    wire('form-fraud', 'fraud-result', 'fraud-error', function () {
      var rows = [];
      for (var i = 1; i <= 6; i++) {
        rows.push({ number: val('frd-number-' + i), buyer: val('frd-buyer-' + i), totalRaw: val('frd-total-' + i) });
      }
      var r = computeFraud(rows, val('frd-threshold'));
      var flagLabels = {
        'round-amount': 'Round amount',
        'just-below-approval-threshold': 'Just below approval threshold',
        'repeated-buyer-amount': 'Repeated buyer + amount'
      };
      var tbody = $('frd-lines');
      tbody.innerHTML = '';
      r.flagged.forEach(function (f) {
        addCells(tbody, [f.number, f.buyer, inr(f.total),
          f.flags.map(function (flag) { return flagLabels[flag] || flag; }).join(', ')], false);
      });
      $('frd-r-flagged').textContent = String(r.flaggedCount) + ' of ' + String(r.invoiceCount);
      $('frd-note').textContent = 'Review indicators only — not proof of fraud. ' + (r.flaggedCount === 0
        ? 'No invoice matched a round-amount, just-below-threshold, or repeated buyer-and-amount pattern.'
        : 'Each flagged invoice has an innocent explanation possible (a fixed-price contract, a genuine discount). A human should look at the supporting documents before drawing any conclusion.');
    });

    // --- Analytics tab ---
    wire('form-analytics', 'analytics-result', 'analytics-error', function () {
      var rows = [];
      for (var i = 1; i <= 4; i++) {
        rows.push({ number: val('anl-number-' + i), date: val('anl-date-' + i), dueDate: val('anl-due-' + i),
          totalRaw: val('anl-total-' + i), paidRaw: val('anl-paid-' + i), paidDate: val('anl-paid-date-' + i) });
      }
      var r = computeAnalytics(rows, val('anl-asof'));
      $('anl-r-billed').textContent = inr(r.totalBilled);
      $('anl-r-collected').textContent = inr(r.totalCollected);
      $('anl-r-outstanding').textContent = inr(r.outstanding);
      $('anl-r-collection').textContent = pct(r.collectionRatePct);
      $('anl-r-overdue').textContent = inr(r.overdueOutstanding) + ' (' + pct(r.overduePctOfOutstanding) + ' of outstanding)';
      $('anl-r-average').textContent = inr(r.averageInvoiceValue);
      $('anl-r-days').textContent = r.averageDaysToPay === null ? 'No paid dates entered' : numText(r.averageDaysToPay) + ' days';
      $('anl-r-score').textContent = numText(r.healthScore);
      $('anl-r-band').textContent = r.band;
      $('anl-note').textContent = 'Health score ' + numText(r.healthScore) + ' (' + r.band + ') — this toolkit\'s own scale: 60% collection rate plus 40% not-overdue share of outstanding. ' +
        (r.band === 'Excellent' || r.band === 'Good'
          ? 'Collections are healthy; keep the follow-up rhythm that got you here.'
          : 'Collecting faster moves this score most: chase overdue invoices first, then shorten payment terms on new ones.');
    });
  }

  var api = {
    computeTotals: computeTotals, computeFormat: computeFormat,
    computeDuplicates: computeDuplicates, computeNumbering: computeNumbering,
    computeAging: computeAging, computeCredit: computeCredit, computeTax: computeTax,
    computeSpike: computeSpike, computeFraud: computeFraud, computeAnalytics: computeAnalytics,
    inr: inr, pct: pct, numText: numText
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof globalThis !== 'undefined') globalThis.InvoiceToolkit = api;
})();
