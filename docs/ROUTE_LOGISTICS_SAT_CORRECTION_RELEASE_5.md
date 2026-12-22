# Route Logistics — SAT Correction Release 5

**Date:** December 21, 2026. **Scope:** Targeted estimate, invoice, history, Quick Start, and test corrections. **Starting application baseline:** `07dc738e616b79e07239c3491742fe840913b87b`, Netlify `6b2998127e8c22d29d0c5d78`. **Release 5 application commit:** `0ad26ab8a233752265fb6b2fe911f30186a2d642`. The later Release 4 documentation commit is preserved. No demonstration or financial records were changed during development.

## Executive summary and findings

| Finding | Disposition | Correction |
| --- | --- | --- |
| RL-SAT-033 | Implemented; owner visual check pending | Estimate pricing headers and inputs now share the same six-column grid. Unit Price and Discount headings include dollar units. |
| RL-SAT-045 | Implemented; owner visual check pending | Quick Start labels wrap in the available sidebar width, with compact reorder/remove controls on a separate row and accessible names. |
| RL-SAT-047 | Implemented; owner check pending | Authorized invoice ledger history resolves company-scoped actor names, shows method with each payment, and shows recorded credit/reversal reasons where available. Original actor IDs and ledger records remain. |
| RL-SAT-048 | Implemented; controlled email check pending | Dialog status refresh preserves the typed delivery recipient, displays the saved and last-delivery addresses separately, polls only while in progress, blocks concurrent requests, and requires recipient confirmation for resend. The server rejects a conflicting recipient while a message for the same issued snapshot is queued or sending. |
| RL-SAT-051 | Implemented; historical detail limitation | Job history uses business labels for assignment and rescheduling attention. An identical historical checklist label becomes a generic update when authoritative prior names are unavailable. Existing revision reasons are persisted and displayed when entered; the Jordan Vale history contains no supported reason to reconstruct. |
| RL-SAT-052 | Implemented for new approvals; historical evidence remains unavailable | The public approval page identifies the intended customer and asks for the approving person's full name and authority acknowledgment. New, exact-version approvals store an evidence record including the link-bound recipient, scope, amount, terms, server time, and decision. Management History shows the record. The customer can print a separate approval confirmation; immutable prior PDFs remain untouched. New invoices created from approved estimates carry the source estimate number and version into their issued PDF when reliably present. |
| Mobile CI mock | Corrected | The estimate-screen test now mocks the portal boundary expected by the current UI and uses current control labels; its meaningful assertions remain active. No mobile production code or native version changed. |

## Root causes and security boundaries

The estimate heading and row used different final-column sizing. Quick Start controls shared the narrow sidebar line with labels. Invoice status refresh rebuilt dialog state from the saved customer email, replacing the delivery-only entry. Mail idempotency covered the same recipient but needed a guard against a second recipient while the first message was in flight. Ledger history returned stable actor IDs without a scoped display-name projection. The accepted estimate did not retain a single management-facing evidence bundle tied to the exact approval link and version.

New approval evidence is stored through the existing server transaction and audit mechanism. The public approval response contains only the intended customer, signer, number, version, amount, and time; it does not expose an alternate delivery email or internal notes. Non-management staff projections omit the detailed evidence. An emailed link establishes access to that link, not a verified legal identity. Existing approval-link expiration, version binding, and replay protection remain.

The invoice ledger's underlying actor IDs, amounts, timestamps, reversal relationships, and balances remain unchanged. No historical estimate approval or invoice is renumbered or backfilled. Estimate and invoice PDFs continue to exclude private notes. The original estimate PDF remains immutable; the printable acceptance confirmation is generated from the accepted public page.

## Changed components

- Backend: estimate approval evidence and public confirmation in `functions/estimates.js`; invoice mail duplicate guard in `functions/invoiceEmail.js`; ledger actor names in `functions/invoiceLedger.js`; reliable source-estimate reference in `functions/invoices.js`, `functions/shared/invoiceV2.js`, and `functions/invoicePdf.js`.
- Web: `EstimatesPage.jsx`, `EstimateApprovalPage.jsx`, `InvoicesPage.jsx`, `InvoiceLedgerDialog.jsx`, `JobChangeHistory.jsx`, and `QuickStartNavigation.jsx`.
- Tests: focused Functions, emulator, UI, browser, and mobile estimate-screen cases. No mobile production source, rules, indexes, unrelated files, or deployment configuration are part of the release.

## Validation and production deployment

| Check | Result |
| --- | --- |
| Web lint and production build | PASS — ESLint and Vite, 1,540 modules. |
| Web unit and UI tests | PASS — 603 tests. |
| Functions unit tests | PASS — 262 passed, 1 skipped. |
| Mobile regression | PASS — 480 tests. Focused estimate-screen file PASS — 19 tests. |
| Focused estimate and financial emulator | PASS — 31 tests against final source. |
| Pricing layout browser test | PASS at 1366 × 768 and 1920 × 1080, 100% zoom. |
| Browser smoke | PASS — 21 Chromium cases. |
| Full CI | PASS — [run 50940240650](https://github.com/suntan-superman/routeLogisticsWeb/actions/runs/50940240650) for application commit `0ad26ab`; web, mobile, browser smoke, Functions, rules, and end-to-end jobs succeeded. The optional full browser job was skipped by workflow configuration. |
| Production web | PASS — Netlify `6b29cb5387582ef9b2290b45` published Release 5 commit; `/`, `/jobs`, `/estimates`, and `/invoices` returned HTTP 200. |
| Production Functions | PASS — `rlEstimate` `rlestimate-00025-sic`; `rlEstimateApproval` `rlestimateapproval-00012-xay`; `rlManageInvoice` `rlmanageinvoice-00007-yes`; `rlInvoiceLedger` `rlinvoiceledger-00004-mok`; `emailInvoice` `emailinvoice-00023-yay`; `rlInvoicePdf` `rlinvoicepdf-00006-hel`; `rlDeliverEmail` `rldeliveremail-00026-zih`. Each receives 100% traffic. |
| Production authorization smoke | PASS — unauthenticated requests to estimate, ledger, invoice email, and invoice PDF callables returned HTTP 401. |

The production mail queue held zero queued and zero sending messages before the worker update. No automated validation sends customer email or mutates production financial records. A controlled owner delivery check is still needed to verify recipient preservation and inbox receipt end to end. No rules, indexes, other Functions, web configuration, or native binaries were deployed.

## Focused owner regression checklist

1. At 100% zoom, verify estimate Quantity, Unit Price, and Discount headers align with their inputs at both standard desktop widths; check a narrower screen and both themes.
2. In Quick Start edit mode, confirm complete labels, accessible reorder/remove controls, saved order, and navigation.
3. On an existing synthetic invoice, inspect payment, credit, and reversal rows for readable actor names, methods, reasons, and unchanged balance.
4. On a new synthetic issued invoice sent only to an owner-controlled address, enter a delivery-only override, refresh while queued, and confirm the field stays entered, the last-delivery recipient is distinct, and Send is disabled until completion. Confirm the saved customer email is unchanged. If intentionally resending, verify the confirmation names the actual recipient and separately check the inbox.
5. Inspect a synthetic job History tab for business labels, available revision reasons, and no fabricated historical checklist name or reason.
6. Approve a new synthetic estimate from its exact versioned link using an explicitly entered signer name. Confirm the intended customer appears, the management acceptance record shows the link-bound recipient and server timestamp, and the printed confirmation identifies signer, number, version, and amount. Confirm private notes are absent. Inspect a new invoice issued from that approved estimate for its source number and version.

Do not repeat the already accepted Release 4 estimate conversion and payment lifecycle solely for this narrow verification.

## Customer demonstration readiness and remaining acceptance

The owner has accepted the principal Release 4 estimate, conversion, invoice, ledger, Quick Start, and scheduling workflows using synthetic records. Release 5 addresses the remaining presentation and evidence points. Controlled delivery recipient verification, saved past-appointment acknowledgment, preserved work evidence after the earlier reassignment, physical-device acceptance, and the untested portions of the formal 55-case SAT remain open. External pilot readiness also depends on the separate operational recovery, Auth custody, and business onboarding requirements in the commercial-readiness plan. This release does not certify full SAT or external pilot readiness.

## Rollback references

Web: previous published Netlify deployment `6b2998127e8c22d29d0c5d78` and application commit `07dc738e616b79e07239c3491742fe840913b87b`. Previous relevant Function revisions are `rlestimate-00024-rup`, `rlestimateapproval-00011-nep`, `rlmanageinvoice-00006-luq`, `rlinvoiceledger-00003-loh`, `emailinvoice-00022-siz`, `rlinvoicepdf-00005-qop`, and `rldeliveremail-00025-zil`. Roll back only affected Functions if required. Approval evidence created after this release is authoritative history and should not be deleted by a code rollback.
