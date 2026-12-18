# Public route profitability calculator — implementation specification

**Status:** future proposal; not implemented. Prepared December 17, 2026. No email gate for basic results, no industry-average promises, no pricing change.

## Inputs and validation

| Input | Unit / rule |
| --- | --- |
| Daily service stops | Integer > 0. |
| Average revenue per stop | USD ≥ 0. |
| Paid technician hours | Decimal 0–24 per technician-day; label that all paid time, including travel, is included. |
| Fully burdened labor cost | USD/hour ≥ 0, including wages and employer costs. |
| Daily driving distance | Miles ≥ 0. |
| Vehicle fuel economy / fuel price | Miles/gallon > 0; USD/gallon ≥ 0. |
| Materials per stop | USD ≥ 0. |
| Vehicle and overhead expenses | USD/day ≥ 0; avoid counting fuel twice. |
| Target profit margin | 0–<100% of revenue, not markup. |
| Working days per month | Integer 1–31. |
| Optional drive-time scenario | Proposed fewer miles and **assumed average speed** or direct minutes saved; needed because distance alone cannot determine time saved. |

## Deterministic formulas

Use integer cents internally for monetary values, decimal-safe parsing and an explicit rounding rule (display cents with half-up rounding; keep unrounded intermediate values until final outputs). `revenue = stops × averageRevenue`; `fuel = distance / mpg × fuelPrice`; `labor = paidHours × burdenedHourlyCost`; `materials = stops × materialsPerStop`; `expenses = labor + fuel + materials + dailyVehicleAndOverhead`; `profit = revenue − expenses`; `margin = profit / revenue` when revenue > 0, else display “not defined.” `breakEvenPricePerStop = expenses / stops`; `targetPricePerStop = expenses / (stops × (1−targetMargin))`. Daily values × working days gives monthly projections; monthly × 12 gives annual **steady-state illustrations**, not forecasts of demand or seasonality. Show losses as negative, not zero. If labor hours already include driving, do not add a second labor term. A distance reduction changes fuel cost; a time reduction changes labor cost only if paid hours truly decline. Present them separately and disclose assumptions.

## UX and technical approach

- Static public route using existing marketing typography, canonical, structured WebPage/Breadcrumb markup, mobile layout and consent-aware analytics. No Firebase account needed for basic calculation.
- All calculation runs client-side; no inputs stored or sent by default. Tests cover zero revenue, zero stops rejection, 99.9% margin, high values, rounding, impossible speed and annual arithmetic. Accessible labels, keyboard controls, live-result summary and printable result.
- Optional detailed report: explicit button after results. If approved later, reuse an authorized server-side inquiry/email path only after privacy and spam protection review. Collect only necessary email, with **separate unchecked consent** for report delivery and optional marketing. Report delivery consent never implies marketing consent. Do not expose raw inputs in URLs or analytics; do not invent a new endpoint in Phase 1.
- Conversions: consented calculator start/result/report-request events without monetary input values or PII; reconcile email delivery from the actual outbox rather than click events. Implement only after consent review.

**Acceptance:** desktop/390 px, light/dark where used, no required email, formula unit tests, accessibility checks, privacy/consent checks and a source-reviewed example. No regulatory or earnings guarantee.
