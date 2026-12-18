# Route Logistics — SAT Correction Release 3

**Date:** December 18, 2026
**Scope:** Seven owner-reported web findings; no mobile source changes.

## Corrections

| Finding | Root cause | Correction |
| --- | --- | --- |
| RL-SAT-026 desktop login | The login card and supporting copy consumed more than a 768 px desktop viewport. | Reduced vertical spacing and kept password, email code, remember-email, legal links and delivery confirmation accessible. |
| RL-SAT-029 in-progress reassignment | The server required `reviewStartedWork`, but Edit Job provided no way to acknowledge previously recorded work. | Details & Review now shows current and proposed technicians, a work/evidence warning, and an explicit acknowledgment. The existing server check remains authoritative. |
| RL-SAT-030 alert severity menu | The select menu was clipped by the customer dialog's scroll area and fixed footer. | The shared select positions its menu in a portal and flips above the control when needed. Information, Important and Critical remain keyboard accessible. |
| RL-SAT-032 customer property summary | The list relied on a stale or absent summary even when the customer had saved property data. | The summary resolves the saved default property and deduplicates legacy primary-address data; unavailable and genuinely absent states have different labels. |
| RL-SAT-034 estimate property | The estimate form expected a typed address and did not load the customer's authorized saved properties. | The existing property directory now selects the default, supports multiple properties, clears selection on customer change, and allows an explicit different address. The estimate API checks that the property belongs to the selected customer and tenant. |
| RL-SAT-031 estimate management | The creation action implied that a photograph was mandatory. | The action reads “+ New Estimate”; ordinary drafts remain photo optional. |
| RL-SAT-033 estimate workspace | Oversized sections and an empty unsaved Review & Send tab hid the draft's next steps. | Added a compact persistent header, contextual save wording, grouped details and pricing, exact client-side total preview, optional note disclosure, useful unsaved review guidance, and compact version history. Approval and delivery remain separate. |

## Integrity and acceptance boundaries

Estimate drafts remain unnumbered. Server-calculated totals, management approval, immutable versions, private note exclusions, photo authorization, and customer delivery permissions remain authoritative. The new saved-property validation rejects a property belonging to another customer or tenant. No existing customer, job, invoice, or demonstration record was changed as part of this release.

The accepted mobile baseline is iOS **1.0.4 (7)** and Android **1.0.4 (9)**. Different platform build numbers are intentional. Prior owner evidence remains: connected baseline 14/14, offline capture and persistence 20/20, reconnection and synchronization 28/28, M11 and X09 verified on both platforms, Android concurrent critical alerts 10/10. M12 remains partially accepted. RL-SAT-027 and RL-SAT-028 remain resolved. This release does not change mobile binaries or repeat those accepted checks.

Automated UI and API checks are implementation evidence. They do not complete the outstanding owner acceptance for estimate delivery, customer portal, invoice, or payment flows. The master reconciliation remains partial for those journeys until their named physical or controlled production checks are completed.

## Validation

| Check | Result |
| --- | --- |
| Web lint | PASS |
| Web unit/UI suite | PASS — 601 tests |
| Functions suite | PASS — 261 tests, 1 skipped |
| Estimate Firestore/Auth emulator suite | PASS — 19 tests |
| Production web build | PASS |
| Focused browser login and estimate workspace | PASS — 3 Chromium tests |
| Browser estimate creation and saved total (PW-OPS-09) | PASS — 1 Chromium test |

Focused tests cover login viewport geometry, reassignment acknowledgment, severity-menu keyboard access, property summaries, single and multiple saved properties, tenant/customer property association, ordinary photo-optional estimates, prospect fields, draft preview rounding, unsaved review guidance, and retained estimate lifecycle checks.

## Deployment evidence

Application commit: `9a58e58ad9e2af53b01381d7307853dabc567c28` on `main`; `origin/main` matched after push. Netlify production deployment `6b2597c8da5c74a46398e7f5` reached `ready` and published that exact commit at `2026-12-18T20:30:20.788Z`. Read-only production requests to `/`, `/login`, `/estimates`, and `/customers` returned HTTP 200.

The only changed backend Function, `routelogistics:rlEstimate`, deployed successfully as Cloud Run revision `rlestimate-00023-deh` in `us-central1` with 100% traffic. No Firestore rule or index change was required. The initial unprefixed Firebase filter matched no Function and deployed nothing; the successful command used the existing `routelogistics` codebase prefix.

## Owner regression checklist

1. At 100% zoom, sign in with password and request an email code at 1366 × 768. Confirm the primary action stays visible.
2. In Edit Job, change an in-progress appointment's technician. Review the old/new names and acknowledge started work before confirming. Cancel once and verify no change.
3. In Customer Details, open property alert severity near the dialog footer. Select Critical by mouse and keyboard.
4. Confirm Jordan Vale's saved default property appears in Customer Management and when creating an estimate. Confirm Maya Ellis's two properties remain distinct and selectable.
5. Create an ordinary estimate without a photo. Inspect live subtotal, discounts, tax, and total; save a draft; confirm the server total and Review & Send state.
6. Verify private notes stay out of customer PDF and delivery requires separate management approval.

## Remaining limitations

The named Jordan and Maya production records were not modified or used for automated production tests. Their exact data must be confirmed by the owner during the read-only UI checks above. Photo and service-area verification continue to use the existing production services; no live customer email was sent during validation.
