'use strict';
/**
 * U-STACK Category C — Invoice & Transaction Management Toolkit v1 (core logic).
 * Pure calculation functions (client-side, no dependencies).
 * Covers index apps #41 Invoice Error Validator, #42 Invoice Format
 * Compliance Checker, #43 Duplicate Invoice Detector, #44 Invoice Aging
 * Tracker, #46 Credit Note Manager (amount check), #53 Invoice Fraud
 * Pattern Detector (indicators only), #54 Invoice Numbering Gap Detector,
 * #56 Invoice Tax Split Checker, #57 Invoice Volume Spike Detector,
 * #60 Invoice Analytics Dashboard (core numbers only).
 * (#45 approval workflow, #47 debit notes, #48-52 OCR/conversion/register
 * cleaning, #55 manual-vs-system compare, #58 archive, #59 audit trail need
 * saved state, files or OCR — later steps. Invoice generation itself sits
 * in Category A GST toolkit; Invoice Reminders already live covers sending.)
 * All amounts in INR, 2 decimals, ROUND_HALF_UP. Percentages are plain
 * numbers (18 means 18%). Dates are 'YYYY-MM-DD' compared in UTC.
 * GSTIN check is format-only (no checksum, no portal lookup). Fraud flags
 * are review indicators, never proof of fraud. Spike multiple and health
 * weights are this toolkit's own documented conventions.
 */
function round2(n){var s=n<0?-1:1;return s*Math.round((Math.abs(n)+Number.EPSILON)*100)/100;}
function checkNonNegative(n,name){if(typeof n!=='number'||!isFinite(n)||n<0)throw new Error(name+' must be a non-negative finite number');}
function checkPct100(n,name){checkNonNegative(n,name);if(n>100)throw new Error(name+' must be between 0 and 100');}
function checkArray(v,name,allowEmpty){if(!Array.isArray(v)||(!allowEmpty&&v.length===0))throw new Error(name+' must be a '+(allowEmpty?'':'non-empty ')+'array');}
function checkName(v,name){var s=String(v||'').trim();if(!s)throw new Error(name+' must be non-empty');return s;}
function parseDate(s,name){
  if(typeof s!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(s))throw new Error(name+' must be a YYYY-MM-DD date string');
  var p=s.split('-').map(Number),ms=Date.UTC(p[0],p[1]-1,p[2]),d=new Date(ms);
  if(d.getUTCFullYear()!==p[0]||d.getUTCMonth()!==p[1]-1||d.getUTCDate()!==p[2])throw new Error(name+' is not a real calendar date: '+s);
  return ms;
}
function daysBetween(fromMs,toMs){return Math.floor((toMs-fromMs)/86400000);}

/** #41: recompute line totals, discount, tax and grand total; flag any
 *  stated figure that differs from the recomputed one by more than 1 paisa. */
function invoiceTotalsCheck(input){
  if(!input||typeof input!=='object')throw new Error('input must be an object');
  checkArray(input.items,'items',false);
  var gross=0,lineDiscount=0;
  var lines=input.items.map(function(it,i){
    if(!it||typeof it!=='object')throw new Error('items['+i+'] must be an object');
    checkNonNegative(it.qty,'items['+i+'].qty');
    if(it.qty===0)throw new Error('items['+i+'].qty must be greater than 0');
    checkNonNegative(it.unitPrice,'items['+i+'].unitPrice');
    var dPct=it.discountPct===undefined?0:it.discountPct;
    checkPct100(dPct,'items['+i+'].discountPct');
    var lineGross=round2(it.qty*it.unitPrice);
    var lineDisc=round2(lineGross*dPct/100);
    gross+=lineGross;lineDiscount+=lineDisc;
    return{qty:it.qty,unitPrice:round2(it.unitPrice),gross:lineGross,
      discount:lineDisc,net:round2(lineGross-lineDisc)};
  });
  gross=round2(gross);lineDiscount=round2(lineDiscount);
  var invoiceDiscount=input.discountAmount===undefined?0:input.discountAmount;
  checkNonNegative(invoiceDiscount,'discountAmount');
  if(invoiceDiscount>round2(gross-lineDiscount))throw new Error('discountAmount exceeds net subtotal');
  var taxable=round2(gross-lineDiscount-invoiceDiscount);
  var taxRate=input.taxRatePct===undefined?0:input.taxRatePct;
  checkPct100(taxRate,'taxRatePct');
  var tax=round2(taxable*taxRate/100);
  var total=round2(taxable+tax);
  var mismatches=[];
  [['statedSubtotal',taxable],['statedTax',tax],['statedTotal',total]].forEach(function(pair){
    if(input[pair[0]]!==undefined){
      checkNonNegative(input[pair[0]],pair[0]);
      if(Math.abs(round2(input[pair[0]])-pair[1])>0.01)
        mismatches.push({field:pair[0],stated:round2(input[pair[0]]),expected:pair[1],
          difference:round2(input[pair[0]]-pair[1])});
    }
  });
  return{lines:lines,grossSubtotal:gross,lineDiscount:lineDiscount,
    invoiceDiscount:round2(invoiceDiscount),taxableAmount:taxable,
    taxRatePct:taxRate,taxAmount:tax,total:total,
    mismatches:mismatches,valid:mismatches.length===0};
}

/** #42: required-field and format check. GSTIN format only:
 *  2-digit state + 10-char PAN pattern + entity + 'Z' + check char. */
var GSTIN_RE=/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
function invoiceFormatCheck(input){
  if(!input||typeof input!=='object')throw new Error('input must be an object');
  var missing=[],issues=[];
  ['number','sellerName','buyerName'].forEach(function(f){
    if(!String(input[f]||'').trim())missing.push(f);
  });
  if(!input.date)missing.push('date');
  else{try{parseDate(input.date,'date');}catch(e){issues.push(e.message);}}
  if(!Array.isArray(input.items)||input.items.length===0)missing.push('items');
  if(input.total===undefined)missing.push('total');
  else if(typeof input.total!=='number'||!isFinite(input.total)||input.total<0)
    issues.push('total must be a non-negative finite number');
  if(input.requireGstin&&!String(input.sellerGstin||'').trim())missing.push('sellerGstin');
  if(String(input.sellerGstin||'').trim()&&!GSTIN_RE.test(String(input.sellerGstin).trim().toUpperCase()))
    issues.push('sellerGstin format invalid (expected 15-char GSTIN pattern)');
  if(String(input.buyerGstin||'').trim()&&!GSTIN_RE.test(String(input.buyerGstin).trim().toUpperCase()))
    issues.push('buyerGstin format invalid (expected 15-char GSTIN pattern)');
  if(input.requirePlaceOfSupply&&!String(input.placeOfSupply||'').trim())missing.push('placeOfSupply');
  return{missing:missing,issues:issues,compliant:missing.length===0&&issues.length===0};
}

/** #43: exact duplicate numbers, plus suspect groups sharing
 *  buyer + date + total under different numbers. */
function duplicateInvoices(invoices){
  checkArray(invoices,'invoices',false);
  var byNumber={},byKey={};
  invoices.forEach(function(inv,i){
    if(!inv||typeof inv!=='object')throw new Error('invoices['+i+'] must be an object');
    var number=checkName(inv.number,'invoices['+i+'].number');
    var buyer=checkName(inv.buyer,'invoices['+i+'].buyer');
    parseDate(inv.date,'invoices['+i+'].date');
    checkNonNegative(inv.total,'invoices['+i+'].total');
    (byNumber[number]=byNumber[number]||[]).push(i);
    var key=buyer.toLowerCase()+'|'+inv.date+'|'+round2(inv.total);
    (byKey[key]=byKey[key]||[]).push(number);
  });
  var duplicateNumbers=Object.keys(byNumber).filter(function(n){return byNumber[n].length>1;})
    .map(function(n){return{number:n,count:byNumber[n].length};});
  var suspectGroups=Object.keys(byKey).filter(function(k){
      var nums=byKey[k];return nums.length>1&&new Set(nums).size>1;})
    .map(function(k){var p=k.split('|');
      return{buyer:p[0],date:p[1],total:Number(p[2]),numbers:byKey[k]};});
  return{duplicateNumbers:duplicateNumbers,suspectGroups:suspectGroups,
    invoiceCount:invoices.length,
    clean:duplicateNumbers.length===0&&suspectGroups.length===0};
}

/** #44: outstanding (total - paid) bucketed by days past due date. */
function invoiceAging(invoices,asOf){
  checkArray(invoices,'invoices',false);
  var asOfMs=parseDate(asOf,'asOf');
  var buckets={notDue:0,days1to30:0,days31to60:0,days61to90:0,over90:0};
  var counts={notDue:0,days1to30:0,days31to60:0,days61to90:0,over90:0};
  var outstanding=0,overdue=0;
  var rows=invoices.map(function(inv,i){
    if(!inv||typeof inv!=='object')throw new Error('invoices['+i+'] must be an object');
    var number=checkName(inv.number,'invoices['+i+'].number');
    checkNonNegative(inv.total,'invoices['+i+'].total');
    var paid=inv.paidAmount===undefined?0:inv.paidAmount;
    checkNonNegative(paid,'invoices['+i+'].paidAmount');
    if(paid>inv.total)throw new Error('invoices['+i+'].paidAmount exceeds total');
    var dueMs=parseDate(inv.dueDate,'invoices['+i+'].dueDate');
    var due=round2(inv.total-paid);
    var daysOverdue=Math.max(0,daysBetween(dueMs,asOfMs));
    var bucket=due===0?'paid':daysOverdue===0?'notDue':daysOverdue<=30?'days1to30':
      daysOverdue<=60?'days31to60':daysOverdue<=90?'days61to90':'over90';
    if(bucket!=='paid'){buckets[bucket]+=due;counts[bucket]++;}
    outstanding+=due;if(daysOverdue>0)overdue+=due;
    return{number:number,outstanding:due,daysOverdue:daysOverdue,bucket:bucket};
  });
  Object.keys(buckets).forEach(function(k){buckets[k]=round2(buckets[k]);});
  outstanding=round2(outstanding);overdue=round2(overdue);
  return{rows:rows,buckets:buckets,counts:counts,outstanding:outstanding,
    overdueAmount:overdue,
    overduePct:outstanding>0?round2(overdue/outstanding*100):0};
}

/** #46: credit notes against one invoice — total, remaining, over-credit. */
function creditNoteCheck(input){
  if(!input||typeof input!=='object')throw new Error('input must be an object');
  checkNonNegative(input.invoiceTotal,'invoiceTotal');
  checkArray(input.creditNotes,'creditNotes',true);
  var seen={},total=0,duplicates=[];
  input.creditNotes.forEach(function(cn,i){
    if(!cn||typeof cn!=='object')throw new Error('creditNotes['+i+'] must be an object');
    var number=checkName(cn.number,'creditNotes['+i+'].number');
    checkNonNegative(cn.amount,'creditNotes['+i+'].amount');
    if(seen[number])duplicates.push(number);seen[number]=true;
    total+=cn.amount;
  });
  total=round2(total);
  return{invoiceTotal:round2(input.invoiceTotal),totalCredit:total,
    remaining:round2(input.invoiceTotal-total),
    overCredited:total>round2(input.invoiceTotal),
    excess:round2(Math.max(0,total-input.invoiceTotal)),
    duplicateNumbers:duplicates,creditNoteCount:input.creditNotes.length};
}

/** #54: trailing-number sequence per prefix — gaps and duplicates. */
function numberingGaps(numbers){
  checkArray(numbers,'numbers',false);
  var groups={};
  numbers.forEach(function(raw,i){
    var s=checkName(raw,'numbers['+i+']');
    var m=s.match(/^(.*?)(\d+)$/);
    if(!m)throw new Error('numbers['+i+'] has no trailing number: '+s);
    var prefix=m[1],num=parseInt(m[2],10);
    (groups[prefix]=groups[prefix]||[]).push(num);
  });
  var result=Object.keys(groups).sort().map(function(prefix){
    var nums=groups[prefix].slice().sort(function(a,b){return a-b;});
    var seen={},duplicates=[],gaps=[];
    nums.forEach(function(n){if(seen[n])duplicates.push(n);seen[n]=true;});
    for(var n=nums[0];n<=nums[nums.length-1];n++)if(!seen[n])gaps.push(n);
    return{prefix:prefix,count:nums.length,min:nums[0],max:nums[nums.length-1],
      gaps:gaps,duplicates:duplicates};
  });
  return{groups:result,
    totalGaps:result.reduce(function(a,g){return a+g.gaps.length;},0),
    totalDuplicates:result.reduce(function(a,g){return a+g.duplicates.length;},0)};
}

/** #56: intra-state (same state code) = CGST+SGST halves; inter-state = IGST. */
function taxSplitCheck(input){
  if(!input||typeof input!=='object')throw new Error('input must be an object');
  checkNonNegative(input.taxableAmount,'taxableAmount');
  checkPct100(input.taxRatePct,'taxRatePct');
  var seller=checkName(input.sellerStateCode,'sellerStateCode');
  var pos=checkName(input.placeOfSupplyStateCode,'placeOfSupplyStateCode');
  if(!/^\d{2}$/.test(seller))throw new Error('sellerStateCode must be a 2-digit state code');
  if(!/^\d{2}$/.test(pos))throw new Error('placeOfSupplyStateCode must be a 2-digit state code');
  var intra=seller===pos;
  var tax=round2(input.taxableAmount*input.taxRatePct/100);
  var expected=intra?{cgst:round2(tax/2),sgst:round2(tax-round2(tax/2)),igst:0}
                    :{cgst:0,sgst:0,igst:tax};
  var mismatches=[];
  ['cgst','sgst','igst'].forEach(function(f){
    var stated=input[f]===undefined?0:input[f];
    checkNonNegative(stated,f);
    if(Math.abs(round2(stated)-expected[f])>0.01)
      mismatches.push({field:f,stated:round2(stated),expected:expected[f]});
  });
  return{intraState:intra,taxAmount:tax,expected:expected,
    mismatches:mismatches,valid:mismatches.length===0};
}

/** #57: days whose invoice count exceeds thresholdMultiple x the mean
 *  (mean includes the spike days; convention, default multiple 2). */
function volumeSpike(dailyCounts,thresholdMultiple){
  checkArray(dailyCounts,'dailyCounts',false);
  var multiple=thresholdMultiple===undefined?2:thresholdMultiple;
  if(typeof multiple!=='number'||!isFinite(multiple)||multiple<=0)
    throw new Error('thresholdMultiple must be a positive finite number');
  var total=0;
  var rows=dailyCounts.map(function(d,i){
    if(!d||typeof d!=='object')throw new Error('dailyCounts['+i+'] must be an object');
    parseDate(d.date,'dailyCounts['+i+'].date');
    if(!Number.isInteger(d.count)||d.count<0)
      throw new Error('dailyCounts['+i+'].count must be a non-negative integer');
    total+=d.count;
    return{date:d.date,count:d.count};
  });
  var average=round2(total/rows.length);
  var limit=average*multiple;
  var spikes=rows.filter(function(r){return r.count>limit;})
    .map(function(r){return{date:r.date,count:r.count,
      multipleOfAverage:average>0?round2(r.count/average):0};});
  return{days:rows.length,totalInvoices:total,averagePerDay:average,
    thresholdMultiple:multiple,spikeLimit:round2(limit),spikes:spikes};
}

/** #53: review indicators only — round amount, just below an approval
 *  threshold (>=90% of it, below it), same buyer+amount repeated. */
function fraudIndicators(invoices,approvalThreshold){
  checkArray(invoices,'invoices',false);
  checkNonNegative(approvalThreshold,'approvalThreshold');
  if(approvalThreshold===0)throw new Error('approvalThreshold must be greater than 0');
  var amountSeen={};
  invoices.forEach(function(inv,i){
    if(!inv||typeof inv!=='object')throw new Error('invoices['+i+'] must be an object');
    checkName(inv.number,'invoices['+i+'].number');
    checkName(inv.buyer,'invoices['+i+'].buyer');
    checkNonNegative(inv.total,'invoices['+i+'].total');
    var key=String(inv.buyer).trim().toLowerCase()+'|'+round2(inv.total);
    amountSeen[key]=(amountSeen[key]||0)+1;
  });
  var flagged=[];
  invoices.forEach(function(inv){
    var flags=[];
    if(inv.total>0&&round2(inv.total)%1000===0)flags.push('round-amount');
    if(inv.total>=approvalThreshold*0.9&&inv.total<approvalThreshold)
      flags.push('just-below-approval-threshold');
    var key=String(inv.buyer).trim().toLowerCase()+'|'+round2(inv.total);
    if(amountSeen[key]>1)flags.push('repeated-buyer-amount');
    if(flags.length)flagged.push({number:String(inv.number).trim(),
      buyer:String(inv.buyer).trim(),total:round2(inv.total),flags:flags});
  });
  return{flagged:flagged,flaggedCount:flagged.length,invoiceCount:invoices.length,
    note:'Indicators for human review only — not proof of fraud.'};
}

/** #60: billed/collected/outstanding, collection rate, overdue share,
 *  average days to pay, and a 0-100 health score
 *  (60% collection rate + 40% not-overdue share of outstanding;
 *  full not-overdue credit when nothing is outstanding). */
function invoiceAnalytics(invoices,asOf){
  checkArray(invoices,'invoices',false);
  var asOfMs=parseDate(asOf,'asOf');
  var billed=0,collected=0,overdueOutstanding=0,payDays=[],paidCount=0;
  invoices.forEach(function(inv,i){
    if(!inv||typeof inv!=='object')throw new Error('invoices['+i+'] must be an object');
    checkName(inv.number,'invoices['+i+'].number');
    checkNonNegative(inv.total,'invoices['+i+'].total');
    var paid=inv.paidAmount===undefined?0:inv.paidAmount;
    checkNonNegative(paid,'invoices['+i+'].paidAmount');
    if(paid>inv.total)throw new Error('invoices['+i+'].paidAmount exceeds total');
    var issueMs=parseDate(inv.date,'invoices['+i+'].date');
    var dueMs=parseDate(inv.dueDate,'invoices['+i+'].dueDate');
    billed+=inv.total;collected+=paid;
    var outstanding=round2(inv.total-paid);
    if(outstanding>0&&asOfMs>dueMs)overdueOutstanding+=outstanding;
    if(inv.paidDate){
      var paidMs=parseDate(inv.paidDate,'invoices['+i+'].paidDate');
      if(paidMs<issueMs)throw new Error('invoices['+i+'].paidDate is before date');
      payDays.push(daysBetween(issueMs,paidMs));paidCount++;
    }
  });
  billed=round2(billed);collected=round2(collected);
  overdueOutstanding=round2(overdueOutstanding);
  var outstandingTotal=round2(billed-collected);
  var collectionRate=billed>0?round2(collected/billed*100):0;
  var overduePct=outstandingTotal>0?round2(overdueOutstanding/outstandingTotal*100):0;
  var score=round2(0.6*collectionRate+0.4*(100-overduePct));
  return{invoiceCount:invoices.length,totalBilled:billed,totalCollected:collected,
    outstanding:outstandingTotal,collectionRatePct:collectionRate,
    overdueOutstanding:overdueOutstanding,overduePctOfOutstanding:overduePct,
    averageInvoiceValue:round2(billed/invoices.length),
    averageDaysToPay:payDays.length?round2(payDays.reduce(function(a,b){return a+b;},0)/payDays.length):null,
    paidCount:paidCount,healthScore:score,
    band:score>=85?'Excellent':score>=65?'Good':score>=45?'Watch':'At risk'};
}

var api={invoiceTotalsCheck:invoiceTotalsCheck,
  invoiceFormatCheck:invoiceFormatCheck,duplicateInvoices:duplicateInvoices,
  invoiceAging:invoiceAging,creditNoteCheck:creditNoteCheck,
  numberingGaps:numberingGaps,taxSplitCheck:taxSplitCheck,
  volumeSpike:volumeSpike,fraudIndicators:fraudIndicators,
  invoiceAnalytics:invoiceAnalytics};
if(typeof module!=='undefined'&&module.exports)module.exports=api;
if(typeof globalThis!=='undefined')globalThis.Invoice=api;
