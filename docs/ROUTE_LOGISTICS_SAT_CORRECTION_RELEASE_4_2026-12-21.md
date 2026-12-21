# Route Logistics — SAT Correction Release 4

**Date:** December 21, 2026. **Scope:** Web usability, estimate conversion, invoice delivery and ledger presentation. **Previous serving baseline:** `f2157d913f6d2139106eeb665e5ce10d5c683922`, Netlify `6b29263b9b0fafc61e267f17` (the later marketing release is preserved). **Application release commit:** `07dc738e616b79e07239c3491742fe840913b87b`. **Published Netlify deployment:** `6b2998127e8c22d29d0c5d78`. iOS remains 1.0.4 (7); Android remains 1.0.4 (9).

## Findings register

“Corrected — awaiting owner verification” means source and automated evidence passed; it is not an owner acceptance claim.

| Finding | Disposition | Correction or evidence |
| --- | --- | --- |
| RL-SAT-033 | Corrected — awaiting owner verification | Compact Details, Scope & Pricing, and Review sections; horizontal desktop labels, one pricing header row, shorter field names, compact conversion controls. |
| RL-SAT-035 | Corrected — awaiting owner verification | Branded, indeterminate workspace loading state replaces the blank authentication wait. |
| RL-SAT-036 | Corrected — awaiting owner verification | Floating authenticated Help launcher removed; Help & Support is in the persistent sidebar above account controls. Public support remains. |
| RL-SAT-037 | Corrected — awaiting owner verification | Switching an existing customer to a new prospect clears customer-specific address and property selection. Deliberately entered prospect fields are retained when appropriate. |
| RL-SAT-038 | Corrected — awaiting owner verification | PDF preview requests the browser's fit-page view. Native PDF viewers may ignore the URL view hint; user zoom remains available. |
| RL-SAT-039 | Corrected — awaiting owner verification | Draft estimate downloads use a sanitized customer name and version; numbered estimate and invoice filenames remain recognizable. Storage identifiers are unchanged. |
| RL-SAT-041 | Corrected — awaiting owner verification | Conversion success shows schedule, customer price, and a direct authorized View Job link instead of the internal ID as the primary result. |
| RL-SAT-042 | Corrected — awaiting owner verification | Conversion accepts a validated duration, defaults to one hour, confirms it, and persists it to the job. |
| RL-SAT-043 | Corrected — awaiting owner verification | Approved scope and internal technician notes now enter technician-visible job instructions; customer estimate notes and management review notes do not. Source estimate/version and price remain intact. |
| RL-SAT-044 | Corrected — awaiting owner verification | Conversion validates the saved property against the approved customer and tenant and preserves its ID independently of coverage checks. The designated synthetic job was repaired as described below. |
| RL-SAT-045 | Corrected — awaiting owner verification | Quick Start uses authorized routes, role defaults, a per-user/per-company saved list, collapse, edit, add, remove, and reorder. Full navigation remains below. |
| RL-SAT-046 | Corrected — awaiting owner verification | Draft invoice PDF labels the proposed issue date accurately; issued invoice dates remain immutable. |
| RL-SAT-047 | Corrected — awaiting owner verification | Ledger history serializes server timestamps; UI formats them in the company time zone and uses “Date unavailable” for genuinely absent dates. Manual payments accept a separate payment date and optional memo. |
| RL-SAT-048 | Corrected — awaiting owner verification | Invoice delivery allows a valid one-time recipient override without editing the customer. Mail records and status retain the actual recipient; the worker still cancels when the saved customer identity changes. |
| RL-SAT-049 | Corrected — awaiting owner verification | Invoice presentation separates payments and credits and identifies a credit-only partial balance. Ledger arithmetic and lifecycle status are unchanged. |
| RL-SAT-050 | Corrected — awaiting owner verification | Scheduling or reassignment to a past time requires an explicit checkbox in the existing confirmation; the reason records that acknowledgment. Unrelated edits are unaffected. |
| RL-SAT-051 | Corrected — awaiting owner verification | Job History formats business changes, technician names when resolvable, timestamps, template versions, and recorded reasons; underlying audit data remains. |
| Property alert dark theme | Corrected — awaiting owner verification | Severity cards use theme-aware surfaces, borders, and text. |

## Root causes and production demonstration repair

Estimate conversion copied the approved scope to `scopeOfWork`, while the mobile and web instructions read `notes`. It also copied the address without the approved `servicePropertyId`. The new conversion path validates the property using the approved snapshot and customer record, then copies both the ID and technician instructions. Coverage remains a separate authorization check.

The owner-designated Jordan Vale synthetic estimate `20261221-E001` version 2 and converted job were inspected read-only first. The approved snapshot had a saved property ID and scope; the job's tenant, customer, version, address, and `scopeOfWork` matched. Its instructions exactly matched the customer-facing estimate note, and it lacked a property link. A preconditioned transaction updated only that job's `notes`, `servicePropertyId`, and `serviceProperty.propertyId`, and created one dedicated audit entry. The job remains scheduled, and its price, assignment, visit evidence, and report history were not changed. The transaction would have refused any changed source, job, address, customer, or property relationship. No other record was repaired.

Invoice `Invalid Date` came from returning Firestore Timestamp objects through the callable API without a stable ISO representation. The ledger now returns ISO audit timestamps while preserving the authoritative stored time. The invoice mail worker previously required the queued recipient to equal the customer contact address; it now compares the saved contact snapshot to the current contact while allowing the separately authorized delivery address.

## Changed components

- Backend: `functions/estimates.js`, `invoiceLedger.js`, `invoiceEmail.js`, `invoicePdf.js`, and `mail.js`.
- Web workspace: `EstimatesPage.jsx`, `InvoicesPage.jsx`, `DispatchPage.jsx`, `JobManagementPage.jsx`, `Layout.jsx`, `AuthContext.jsx`, and the assistant, invoice-ledger, job-history, job-form, Dispatch change, provider-confirmation, PDF-preview, and property-alert components. `QuickStartNavigation.jsx` is new.
- Web helpers: `estimateDraft.js`, `dispatch.js`, and their focused tests.
- Regression and acceptance evidence: relevant UI and emulator tests under `tests/`, browser cases under `tests/browser/`, this release report, the acceptance checklist, and the reconciliation report. No mobile source, rules, indexes, or unrelated screenshots were committed.

## Validation and deployment

| Check | Result |
| --- | --- |
| Web lint | PASS |
| Web unit and UI | PASS — 602 tests |
| Functions | PASS — 261 tests, 1 skipped |
| Focused estimate and financial emulator | PASS — 31 tests, including draft filename, property, delivery, and ledger checks |
| Production web build | PASS — Vite, 1,540 modules |
| Browser smoke | PASS — 20 Chromium cases, including role checks, marketing, Help, invoices, Quick Start, estimate responsiveness, and themes |
| Browser estimate conversion | PASS — approval to scheduled job, authorized tenant scope, and idempotency |
| Browser Dispatch reassignment | PASS — cancel, reassign, reschedule, past-time acknowledgment, and cross-tenant preservation |
| Browser estimate draft | PASS — compact form saves authoritative tax, line prices, and reloads the draft |
| Production web | PASS — Netlify `6b2998127e8c22d29d0c5d78` published commit `07dc738`; `/`, `/jobs`, `/estimates`, and `/invoices` returned HTTP 200; served bundle includes Quick Start and Help & Support |
| Production Functions | PASS — `rlEstimate` `rlestimate-00024-rup`; `rlInvoiceLedger` `rlinvoiceledger-00003-loh`; `emailInvoice` `emailinvoice-00022-siz`; `rlInvoicePdf` `rlinvoicepdf-00005-qop`; `rlDeliverEmail` `rldeliveremail-00025-zil`. Each revision receives 100% traffic. |
| Production callable denial | PASS — unauthenticated requests to estimate, invoice ledger, invoice email, and invoice PDF callables returned HTTP 401. |
| Firestore rules CI follow-up | The full local suite found one date-sensitive test with a hardcoded December 20 due date, now before the current draft issue date. The server correctly denied it. Only the test was changed to derive a seven-day due date from the created draft; its focused emulator file then passed 29/29. Financial authorization code and rules were unchanged. |

The broader non-smoke browser run encountered outdated selectors and test timeouts after the interface redesign. Its Release 4 failures were corrected and rerun as focused passing cases above; the full non-smoke suite was not rerun after those corrections. The production mail queue contained zero queued and zero sending records immediately before worker deployment. No customer email was sent by validation.

The [follow-up CI run](https://github.com/suntan-superman/routeLogisticsWeb/actions/runs/50905488945) passed web, browser smoke, and the full rules-and-Functions job after the date-sensitive test correction. Overall CI remains red only because the unchanged mobile test mock rejects `react-dom`; local `routeLogisticsMobile` tests reproduced the failure, and the immediately preceding production baseline also had a failed mobile CI job. No mobile source or native binary was changed for this release. Netlify did not publish the documentation/test-only follow-up; its public API reports an unpublished `error` state without a log reason. The last published application remains the verified Release 4 deployment above.

No automated test sends production customer mail or creates production financial transactions. The single synthetic job repair above is the only production data mutation in this release.

## Owner regression checklist

1. At normal browser zoom, confirm Customer and Job actions remain reachable and Help & Support opens from the sidebar. Test Quick Start add, remove, reorder, collapse, reload, and another role or company.
2. Create a draft using an existing multi-property customer, switch to a new prospect, and confirm no prior customer address or property remains. Review Details and pricing at 1366 × 768 in both themes.
3. Convert a newly approved synthetic estimate with a saved property and 90-minute duration. Confirm the job link, scope in technician instructions, selected property profile and alerts, calendar duration, price, and source version. Do not use a real customer.
4. Inspect Jordan Vale's repaired synthetic job Property and Service tabs; confirm its Important and Critical property alerts remain available. Leave historical evidence unchanged.
5. Inspect payment, credit and reversal activity on the existing synthetic invoices. Confirm readable company-local audit times, separate paid/credited amounts, and unchanged balances. Try a past-dated manual payment only if intentionally creating synthetic test activity.
6. Preview a draft invoice and estimate at normal zoom, inspect proposed issue-date wording and download filenames. Inspect job change history and the explicit past-appointment acknowledgment without saving an unintended change.
7. For invoice delivery, use a new synthetic invoice and an owner-supplied inbox. Confirm the override is delivery-only, check worker status, then confirm actual inbox receipt separately. No production email was sent by automated validation.

## Acceptance boundaries and rollback

The December 21 owner PASS evidence for authentication, estimate lifecycle, partial/full manual payments, reversals, credit arithmetic, CSV export, and in-progress reassignment remains valid. This release does not certify every formal SAT case. Owner verification of the corrected interface, invoice delivery receipt, and visual PDF behavior remains outstanding. Native mobile binaries are unchanged.

For rollback, redeploy the previous web commit/deploy above and previous revisions of only the affected Functions. The narrow synthetic job repair is audited and should not be reversed by a broad data rollback. Existing immutable financial records and ledger entries remain authoritative.
