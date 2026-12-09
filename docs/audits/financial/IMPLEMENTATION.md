# Financial workflow implementation (local validation)

This implementation is prepared locally. It has **not** been committed, pushed, or deployed. No production invoice or payment records were changed, and no invoice email was sent.

## Existing systems reused

- Firebase Authentication, company membership and capability checks, tenant-scoped Firestore data, audit records, and the existing email outbox/worker.
- Existing completed jobs, estimate approvals, customer portal authentication, and PDF library.
- Stripe remains test-only. QuickBooks accounting writes remain disabled.

## New financial model

- New invoices carry `financialVersion: 2`. Drafts can start from one completed billable visit, a same-customer group of visits, or management-entered lines. Each source visit has a claim to prevent duplicate billing. Estimate visits are nonbillable.
- A draft moves through `awaiting_approval`, `approved`, and `issued`. Issuing freezes a customer-facing snapshot and tenant-specific invoice number. Issued content cannot be edited in place. Corrections use credits, reversals, or a separate invoice.
- Monetary calculations use integer cents. Line discounts reduce the taxable subtotal. Payment allocations, credits, and reversals append immutable ledger entries with operation IDs. Balances are recalculated transactionally; the old direct Mark Paid action is unavailable for new invoices.
- The issued snapshot is the source for PDF preview, download, print, and the PDF attached to authorized invoice email. Private notes, technician costs, and other internal fields are excluded. Only explicitly approved photos can be appended.
- The portal receives only authorized issued invoices, balances, allocation history, and PDF access. Provider switching continues to isolate each tenant.
- Company billing settings support manual, daily, weekly, biweekly, and monthly draft/report schedules, grouping, terms, holidays, approved management recipients, and audit history. Scheduled invoice creation never issues or emails a customer invoice. Runs have leases, idempotency, retry state, and management notifications.
- Eight management reports support date range, filters, CSV, and PDF. Financial totals include only new issued invoices and actual ledger entries. Legacy test invoice statuses are not interpreted as payments.

## User interface

- Invoices: draft creation/review, approvals, issued PDF, ledger activity, and authorized email action.
- Company: billing/report scheduling preferences, management recipients, and run history.
- Reports: eight report types with filters and CSV/PDF export.
- Customer portal: issued invoice history, payments, credits, balances, and authorized PDFs.
- Company branding: the logo URL control is wider; a small PNG/JPEG logo can also be uploaded for a reproducible PDF snapshot.

## Validation and release boundary

Synthetic PDFs are `sample-invoice.pdf` and `sample-management-report.pdf` in this directory. They contain no real customer information. Tests cover calculations, lifecycle, tenant and role authorization, ledger idempotency, PDF pagination, portal projection, scheduling, report boundaries, and email attachment construction with a stub transport.

Before release, review the staged diff to exclude unrelated `routeLogisticsWeb/README.md`, `data/`, `debug.log`, and `routeLogisticsWeb/public/logos/`. Production release requires a separate approval to commit/push, publish the web build, deploy the affected Route Logistics Functions, rules and index, and perform read-only production smoke checks. New schedules default to manual; no customer email or historical backfill should occur during deployment.

Physical acceptance remains for PDF print layout, management approval, portal display across two providers, and operator-controlled email delivery. No historical test invoice migration or reconciliation is planned.
