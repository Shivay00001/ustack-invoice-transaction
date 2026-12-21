# U-STACK — Invoice & Transaction Management Toolkit (Category C)

Draft toolkit page from the U-STACK 7 Core Groups build. Not deployed — kept in this private repo until approved for deploy.

## What it does
Seven tabs over `invoice.js`:
1. Totals + format check (GSTIN/format compliance)
2. Duplicates + numbering
3. Aging
4. Credit notes + tax split
5. Volume spike detection
6. Fraud indicators
7. Analytics + health

## Files
- `index.html` — toolkit UI
- `app.js` — compute functions + DOM binding
- `invoice.js` — core invoice logic (browser + Node export)
- `test-invoice.js` — unit tests (18)
- `test-page.js` — page tests against real index.html (24)

## Run
Open `index.html` in a browser. No build step, no dependencies.

## Tests
```sh
node test-invoice.js   # exit 0 = all pass
node test-page.js      # exit 0 = all pass
```
