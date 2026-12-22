# Route Logistics — SAT Correction Release 6

**Date:** December 22, 2026. **Scope:** RL-SAT-045, 047, 048, 053 and acceptance reconciliation. **Starting source:** `e1e7142f07c18be1a80c88134b833d00cb282660`; **starting published web deployment:** `6b2a8439552a63a01d853751`. **Application release commit:** `265c169976dad8d64d3d333d8981f6f5171176f5`; **test follow-up commit:** `34484038ab46128108b0eca7078d35b65caf0877`.

## Executive summary

This release makes the invoice email dialog follow the exact mail attempt while it is open, recovers known payment methods from authoritative receipts, and compresses Quick Start editing and estimate row removal. It changes no payment amounts, customer records, appointment data, mobile code, authorization rules, or mail transport.

| Finding | Disposition | Correction |
| --- | --- | --- |
| RL-SAT-048 | Corrected in source; owner retest pending | Queue result immediately supplies the active attempt ID; status reads target that ID; manual and bounded automatic refresh show progress/error, avoid overlapping calls, reject stale dialog responses, and stop on terminal state, timeout, or close. Send is visibly disabled while active; resend remains explicit. |
| RL-SAT-047 | Corrected in source; owner retest pending | The historical ledger rows omit `method`, but the linked, tenant- and customer-checked receipts record `cash`. History resolves that method, including reversals. Unknown methods display “Payment”, never “Payment payment”. |
| RL-SAT-045 | Corrected in source; owner visual retest pending | Full shortcut labels and compact reorder/remove controls share one editing row in the existing sidebar; accessible names, tooltips, persistence and Add/Done remain. |
| RL-SAT-053 | Corrected in source; owner visual retest pending | Estimate row removal uses a compact, accessible trash control with a narrower action column. Pricing headings and calculations stay intact. |

## Invoice status root cause and safeguards

The provider acceptance was persisted by the existing worker and visible after reopening. The open dialog did not pin the mail attempt returned by the queue operation. Its status query inferred an attempt from the invoice and saved customer email, while the recipient override and resend could point to a different mail ID. The old polling stopped silently after roughly 55 seconds, allowed overlapping requests, had no loading/error feedback for manual Refresh, and reconstructed state from a status result without guarding old responses. The workspace query policy also invalidated invoice queries for the read-only status call. These source defects explain why the in-dialog state could remain stale; no mail-worker persistence failure was found. The selected attempt ID now follows the request through status reads and server validation, with no customer-email mutation.

The status endpoint still requires the existing financial authorization and checks the requested mail document against the invoice and immutable issued-snapshot fingerprint. Server-side duplicate and resend limits remain. Provider acceptance is labeled separately from inbox delivery. Polling lasts at most three minutes, after which the dialog gives a visible timeout and manual Refresh remains available.

## Demonstration and financial preservation

Read-only production inspection confirmed invoice `20261221-I001` was paid with a zero balance and its latest mail attempt had been accepted by the provider. Its saved customer email remained the original synthetic address; the delivery-only override did not replace it. Three original payment receipts had `method: cash`; the ledger rows lacked the field. No financial entry was created, repaired, or reversed. The original Jordan Vale quarterly job retained work notes, visit evidence, and a completed service report after its last reassignment. No job photograph had been established for that job. The approved Maya estimate `20261222-E001`, prior conversions, and all synthetic accounts/jobs remain untouched.

## Changed components

- Server: `functions/invoiceEmail.js` and `functions/invoiceLedger.js`.
- Web: `routeLogisticsWeb/src/pages/InvoicesPage.jsx`, `routeLogisticsWeb/src/pages/EstimatesPage.jsx`, `routeLogisticsWeb/src/components/InvoiceLedgerDialog.jsx`, `routeLogisticsWeb/src/components/QuickStartNavigation.jsx`, and `routeLogisticsWeb/src/services/workspaceQueryPolicy.js`.
- Tests: focused invoice UI and Firestore emulator regressions, workspace invalidation coverage, browser layout checks, and the test-only mobile estimate-screen Heroicons mock required by CI. Mobile production code and build numbers did not change.
- Documents: this report and the three SAT reconciliation/checklist files.

## Validation and deployment

| Check | Result |
| --- | --- |
| Web lint | PASS. |
| Production web build | PASS; 1,540 modules. Local Vite filesystem access required running the build outside the restricted sandbox; no Vite configuration changed. |
| Web unit and UI tests | PASS; 606 tests, including focused open-dialog transition, three-minute timeout, manual refresh error, recipient preservation, and cache invalidation checks. |
| Focused Firestore financial emulator | PASS; 11 cases, including old-ledger receipt method, exact mail attempt, resend and customer email preservation. |
| Browser layout and smoke | PASS; 21 Chromium smoke cases. Focused pricing/Quick Start test passes at 1366 × 768, 1920 × 1080, and 390 × 844 in light and dark, including action alignment and no page overflow. |
| Functions | PASS; 262 passed, 1 skipped. The initial GitHub CI run exposed a missing test-only Heroicons mock in the mobile estimate-screen suite; the focused file passes 19/19 after correction. Follow-up [GitHub CI run 51105983548](https://github.com/suntan-superman/routeLogisticsWeb/actions/runs/51105983548) passed web, mobile, rules and Functions, and browser smoke; browser-full was skipped by workflow configuration. |
| Mobile regression | PASS; 480 tests after the test-only mock correction. No native build or mobile production code changed. |
| Production web | PASS; Netlify deployment `6b2aa00ad9a0d31626ccb9bb` is ready and serves application commit `265c169`; `/`, `/jobs`, `/estimates`, `/invoices`, and `/login` returned HTTP 200. |
| Production Functions | PASS; `emailInvoice` revision `emailinvoice-00024-pay` and `rlInvoiceLedger` revision `rlinvoiceledger-00005-dos` each receive 100% traffic. No other Function, rule or index was deployed. Both callables returned HTTP 401 for unauthenticated requests. |

## Owner regression and remaining readiness

Check the four narrow items in the [execution register](ROUTE_LOGISTICS_ACCEPTANCE_TEST_EXECUTION_CHECKLIST.md). Do not generate a new customer email solely for testing. The owner has already accepted the main estimate, scheduling, invoice and mobile visit workflows; those do not need to be repeated for Release 6. Customer demonstration readiness is supported by those completed synthetic workflows once the four targeted presentation/status checks pass. External commercial pilot readiness still depends on the separate recovery/Auth custody and commercial acceptance gates. Full formal SAT remains open at 5 owner PASS, 4 automated PASS, 39 PARTIAL and 7 PENDING until the remaining cross-device, authorization, offline, portal and financial cases are evidenced.

## Rollback

The previous web deployment is `6b2a8439552a63a01d853751`. The previous affected Function revisions are `emailinvoice-00023-yay` and `rlinvoiceledger-00004-mok`. Roll back only the affected Functions if their new revisions fail, preserving immutable mail and financial history. Neither rollback changes existing mail or ledger records.
