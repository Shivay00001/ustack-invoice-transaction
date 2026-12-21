'use strict';
/** Unit tests for U-STACK Category C invoice.js. V1-V10 hand-computed, E1-E8 edge.
 *  Run: node test-invoice.js (exit 0 = all pass) */
var assert=require('node:assert/strict');var v=require('./invoice.js');
var passed=0,failed=0;
function t(name,fn){try{fn();passed++;console.log('PASS '+name);}catch(e){failed++;console.log('FAIL '+name+' — '+e.message);}}

t('V1 totals: gross 11000, taxable 9500, tax 1710, total 11210; bad stated flagged',function(){
  var r=v.invoiceTotalsCheck({items:[{qty:10,unitPrice:1000,discountPct:10},
    {qty:5,unitPrice:200}],discountAmount:500,taxRatePct:18,
    statedSubtotal:9500,statedTax:1710,statedTotal:11210});
  assert.equal(r.grossSubtotal,11000);assert.equal(r.lineDiscount,1000);
  assert.equal(r.taxableAmount,9500);assert.equal(r.taxAmount,1710);
  assert.equal(r.total,11210);assert.equal(r.valid,true);
  var bad=v.invoiceTotalsCheck({items:[{qty:1,unitPrice:10000}],taxRatePct:18,statedTotal:11000});
  assert.equal(bad.total,11800);assert.equal(bad.valid,false);
  assert.equal(bad.mismatches[0].difference,-800);});
t('V2 format: complete invoice compliant; missing + bad GSTIN flagged',function(){
  var ok=v.invoiceFormatCheck({number:'INV-1',date:'2026-12-01',sellerName:'VQ',
    sellerGstin:'27ABCDE1234F1Z5',buyerName:'Buyer',items:[{}],total:11800,
    requireGstin:true,placeOfSupply:'27',requirePlaceOfSupply:true});
  assert.equal(ok.compliant,true);
  var bad=v.invoiceFormatCheck({number:'',date:'2026-02-30',sellerName:'VQ',
    sellerGstin:'27ABC',buyerName:'',items:[],requireGstin:true});
  assert.equal(bad.compliant,false);
  assert.deepEqual(bad.missing,['number','buyerName','items','total']);
  assert.equal(bad.issues.length,2);});
t('V3 duplicates: INV-1 twice; INV-2/INV-3 suspect same buyer+date+total',function(){
  var r=v.duplicateInvoices([
    {number:'INV-1',buyer:'Acme',date:'2026-12-01',total:10000},
    {number:'INV-1',buyer:'Other',date:'2026-12-02',total:5000},
    {number:'INV-2',buyer:'Beta',date:'2026-12-03',total:7000},
    {number:'INV-3',buyer:'beta',date:'2026-12-03',total:7000}]);
  assert.deepEqual(r.duplicateNumbers,[{number:'INV-1',count:2}]);
  assert.equal(r.suspectGroups.length,1);
  assert.deepEqual(r.suspectGroups[0].numbers,['INV-2','INV-3']);
  assert.equal(r.clean,false);});
t('V4 aging: outstanding 17000, overdue 7000 (41.18%), buckets split',function(){
  var r=v.invoiceAging([
    {number:'A',dueDate:'2026-12-25',total:10000,paidAmount:0},
    {number:'B',dueDate:'2026-11-20',total:5000,paidAmount:1000},
    {number:'C',dueDate:'2026-09-01',total:3000,paidAmount:0},
    {number:'D',dueDate:'2026-11-01',total:2000,paidAmount:2000}],'2026-12-20');
  assert.equal(r.outstanding,17000);assert.equal(r.overdueAmount,7000);
  assert.equal(r.overduePct,41.18);
  assert.equal(r.buckets.notDue,10000);assert.equal(r.buckets.days1to30,4000);
  assert.equal(r.buckets.over90,3000);assert.equal(r.rows[3].bucket,'paid');});
t('V5 credit notes: 3500 against 10000 leaves 6500; 11500 over-credits by 1500',function(){
  var r=v.creditNoteCheck({invoiceTotal:10000,creditNotes:[
    {number:'CN-1',amount:2000},{number:'CN-2',amount:1500}]});
  assert.equal(r.totalCredit,3500);assert.equal(r.remaining,6500);
  assert.equal(r.overCredited,false);
  var over=v.creditNoteCheck({invoiceTotal:10000,creditNotes:[
    {number:'CN-1',amount:8000},{number:'CN-1',amount:3500}]});
  assert.equal(over.overCredited,true);assert.equal(over.excess,1500);
  assert.deepEqual(over.duplicateNumbers,['CN-1']);});
t('V6 numbering gaps: INV- 1,2,4,4,7 -> gaps 3,5,6 duplicate 4',function(){
  var r=v.numberingGaps(['INV-001','INV-002','INV-004','INV-004','INV-007']);
  assert.equal(r.groups[0].prefix,'INV-');
  assert.deepEqual(r.groups[0].gaps,[3,5,6]);
  assert.deepEqual(r.groups[0].duplicates,[4]);
  assert.equal(r.totalGaps,3);assert.equal(r.totalDuplicates,1);});
t('V7 tax split: intra 900+900, inter IGST 1800, wrong split flagged',function(){
  var intra=v.taxSplitCheck({taxableAmount:10000,taxRatePct:18,
    sellerStateCode:'27',placeOfSupplyStateCode:'27',cgst:900,sgst:900,igst:0});
  assert.equal(intra.intraState,true);assert.equal(intra.valid,true);
  var inter=v.taxSplitCheck({taxableAmount:10000,taxRatePct:18,
    sellerStateCode:'27',placeOfSupplyStateCode:'29',cgst:0,sgst:0,igst:1800});
  assert.equal(inter.intraState,false);assert.equal(inter.expected.igst,1800);
  var bad=v.taxSplitCheck({taxableAmount:10000,taxRatePct:18,
    sellerStateCode:'27',placeOfSupplyStateCode:'27',cgst:1800,sgst:0,igst:0});
  assert.equal(bad.valid,false);assert.equal(bad.mismatches.length,2);});
t('V8 volume spike: avg 16.4/day, limit 32.8, 40-count day spikes at 2.44x',function(){
  var r=v.volumeSpike([{date:'2026-12-01',count:10},{date:'2026-12-02',count:12},
    {date:'2026-12-03',count:11},{date:'2026-12-04',count:40},
    {date:'2026-12-05',count:9}]);
  assert.equal(r.totalInvoices,82);assert.equal(r.averagePerDay,16.4);
  assert.equal(r.spikeLimit,32.8);assert.equal(r.spikes.length,1);
  assert.equal(r.spikes[0].date,'2026-12-04');
  assert.equal(r.spikes[0].multipleOfAverage,2.44);});
t('V9 fraud indicators: round, just-below-threshold, repeated buyer-amount',function(){
  var r=v.fraudIndicators([
    {number:'A',buyer:'Acme',total:50000},
    {number:'B',buyer:'Beta',total:47500},
    {number:'C',buyer:'Gamma',total:12345},
    {number:'D',buyer:'Gamma',total:12345},
    {number:'E',buyer:'Delta',total:7777}],50000);
  assert.equal(r.flaggedCount,4);
  assert.deepEqual(r.flagged[0].flags,['round-amount']);
  assert.deepEqual(r.flagged[1].flags,['just-below-approval-threshold']);
  assert.deepEqual(r.flagged[2].flags,['repeated-buyer-amount']);});
t('V10 analytics: billed 40000, collected 15000 (37.5%), score 38.5 At risk',function(){
  var r=v.invoiceAnalytics([
    {number:'1',date:'2026-11-01',dueDate:'2026-11-15',total:10000,
      paidAmount:10000,paidDate:'2026-11-11'},
    {number:'2',date:'2026-11-01',dueDate:'2026-12-01',total:20000,paidAmount:5000},
    {number:'3',date:'2026-12-01',dueDate:'2026-12-25',total:10000,paidAmount:0}],
    '2026-12-20');
  assert.equal(r.totalBilled,40000);assert.equal(r.totalCollected,15000);
  assert.equal(r.outstanding,25000);assert.equal(r.collectionRatePct,37.5);
  assert.equal(r.overdueOutstanding,15000);assert.equal(r.overduePctOfOutstanding,60);
  assert.equal(r.averageInvoiceValue,13333.33);assert.equal(r.averageDaysToPay,10);
  assert.equal(r.healthScore,38.5);assert.equal(r.band,'At risk');});

t('E1 zero/negative qty rejected',function(){
  assert.throws(function(){v.invoiceTotalsCheck({items:[{qty:0,unitPrice:100}]});});
  assert.throws(function(){v.invoiceTotalsCheck({items:[{qty:-1,unitPrice:100}]});});});
t('E2 invoice discount exceeding subtotal rejected',function(){
  assert.throws(function(){v.invoiceTotalsCheck(
    {items:[{qty:1,unitPrice:1000}],discountAmount:1001});});});
t('E3 empty invoice list rejected',function(){
  assert.throws(function(){v.duplicateInvoices([]);});});
t('E4 paidAmount exceeding total rejected in aging',function(){
  assert.throws(function(){v.invoiceAging(
    [{number:'A',dueDate:'2026-12-01',total:1000,paidAmount:1001}],'2026-12-20');});});
t('E5 numbering without trailing number rejected',function(){
  assert.throws(function(){v.numberingGaps(['INV-ABC']);});});
t('E6 non 2-digit state code rejected',function(){
  assert.throws(function(){v.taxSplitCheck({taxableAmount:1000,taxRatePct:18,
    sellerStateCode:'MH',placeOfSupplyStateCode:'27'});});});
t('E7 negative daily count rejected',function(){
  assert.throws(function(){v.volumeSpike([{date:'2026-12-01',count:-1}]);});});
t('E8 paidDate before invoice date rejected',function(){
  assert.throws(function(){v.invoiceAnalytics(
    [{number:'1',date:'2026-12-10',dueDate:'2026-12-20',total:1000,
      paidAmount:1000,paidDate:'2026-12-01'}],'2026-12-20');});});

console.log('\n'+passed+' passed, '+failed+' failed');
process.exit(failed?1:0);
