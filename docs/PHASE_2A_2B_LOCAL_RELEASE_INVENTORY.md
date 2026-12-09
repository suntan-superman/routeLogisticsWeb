# Phase 2A / 2B local release inventory

Status: **local only**. No commit, push, deployment, EAS build, or native build is authorized for these changes. This file records the boundary between the two phases so they can be reviewed separately.

## Phase 2A: critical property and job alerts (preserved)

New modules: `functions/operationalAlerts.js`, `functions/shared/operationalAlerts.js`, `routeLogisticsWeb/src/components/OperationalAlerts.jsx`, and their Phase 2A tests. Phase 2A also has edits in `functions/customerIntake.js`, `functions/index.js`, `functions/offline.js`, `functions/routes.js`, `functions/serviceForms.js`, `functions/workData.js`, `functions/workTracking.js`, `routeLogisticsWeb/src/components/ServicePropertyDirectory.jsx`, `routeLogisticsWeb/src/pages/DispatchPage.jsx`, `routeLogisticsWeb/src/pages/JobManagementPage.jsx`, `routeLogisticsMobile/components/FieldWorkTools.js`, `routeLogisticsMobile/components/JobWorkflow.js`, `routeLogisticsMobile/components/MobileUI.js`, `routeLogisticsMobile/screens/RouteScreen.js`, `routeLogisticsMobile/services/offline.js`, `routeLogisticsMobile/services/offlineQueueCore.js`, and associated tests. These edits were present before Phase 2B began and have not been reverted.

## Phase 2B: fixed note audiences

New components: `routeLogisticsWeb/src/components/NoteVisibilityBadge.jsx` and `routeLogisticsMobile/components/NoteAudience.js`. New projection/compatibility tests: `functions/noteVisibility.test.js`. Phase 2B adds only audience labels to existing fields in `routeLogisticsWeb/src/components/{InquiryWorkspace,InvoiceEditorDialog,JobApplicationLog,JobFormModal,JobWorkDetails,ServicePropertyDirectory}.jsx`, `routeLogisticsWeb/src/pages/{CustomerManagementPage,EstimatesPage}.jsx`, `routeLogisticsMobile/components/{FieldWorkTools,JobWorkflow}.js`, and `routeLogisticsMobile/screens/EstimatesScreen.js`. ServicePropertyDirectory, FieldWorkTools, and JobWorkflow contain **mixed Phase 2A/2B edits**; their diffs must be split by hunk if released separately. Phase 2B adds no stored visibility flag or schema migration.

## Visibility contract and legacy behavior

| Existing field | Audience | Server boundary |
| --- | --- | --- |
| `customers.notes` | Management only | `projectCustomer` excludes it from technician projection; portal customer projection does not include it. |
| `serviceProperties.accessInstructions`, `customers.serviceInstructions`, `jobs.notes` / `dispatchNotes` | Internal: management and assigned technicians | `workData` resolves the property in the tenant and projects it to authorized staff; `publicProperty` and `publicJob` omit it. |
| `jobs.workNotes`, `jobs.actualWorkDone`, `jobs.completionNotes`, visit-event `note`, service-application `notes`, checklist answers | Internal: management and assigned technicians | Job/work/visit reads require company membership and job authorization; customer portal job projection omits all of them. The legacy technician `notes` alias remains mapped to `workNotes`. |
| `rlInquiries.notes` | Internal: management and assigned technicians after scheduling | Inquiry APIs require management; scheduled jobs can receive it as dispatch instructions. Portal projections omit it. |
| `estimates.technicianNotes` | Internal: management and assigned technician | Estimate access enforces assignment and tenant scope; PDF and customer approval projection omit it. |
| `estimates.internalReviewNotes`, `invoices.notes` | Management only | Estimate `staffView` removes review notes for non-management; technician saves preserve old review notes. Invoice APIs require finance management. Customer outputs omit them. |
| `estimates.notes`, `estimates.scopeOfWork` | Customer-facing only after management approves a version | The immutable approved estimate version supplies PDF and approval-link content. Editing requires a new authorized version. |
| `invoices.customerFacingSummary`, `invoices.paymentTerms`, approved line descriptions | Customer-facing only after issue | `publicSnapshot` explicitly selects these fields for immutable PDF/email content. |

These audiences are **field definitions**, not user-controlled classifications. Historical content remains in its original field and is not republished. Offline work-note patches accept only `notes` as an internal work log; visibility flags are rejected. The estimate draft cleaner only retains known fields; technician saves preserve management review notes. Original operation IDs, timestamps, and idempotency remain unchanged.

Customer portal job/property/invoice projections, estimate approval projection, estimate and invoice PDFs, invoice email, SMS templates, and review invitations are explicit customer-facing outputs. They do not interpolate internal notes or operational alerts. Optional approved photos remain governed by the existing approval controls.

## Submitted iOS compatibility and safe rollout

The submitted candidate is documented in `docs/ROUTE_LOGISTICS_IOS_RELEASE_CANDIDATE.md` as source `9b3630460a7d0f9254367c81545ee1664d7a9184`, version 1.0.3, build 5. Inspection of that source confirms the existing assigned-job read and work-operation contract uses `rlReadWorkspace` and `rlApplyJobOperation`; its technician work-note alias is `notes`. Phase 2A adds alert fields without removing those fields. Jobs without active critical alerts continue to read and work through the old contract.

**Release blocker:** Phase 2A server handlers reject normal work on a job with an unacknowledged critical alert. The submitted iOS build has no acknowledgment UI or callable path. Deploying the Phase 2A backend before a compatible mobile build is available would strand older clients on those jobs. Safety checks must remain enforced. Keep Phase 2A backend deployment on hold until a capable mobile version is available for review/use. If a backend-first rollout is unavoidable, add a version-capability response that explicitly requires an app update for critical-alert jobs; do not silently bypass acknowledgment. Phase 2B note labels do not change this API contract.

## Backup and acceptance

The single read-only check on 2026-11-24, `gcloud firestore backups list --project=mi-factotum-field-service --limit=10`, returned an empty list. No completed managed backup was available at that check. Do not treat a scheduled backup policy as evidence of a restorable backup.

Physical iOS/Android acceptance for the Phase 2A critical-alert flow and Phase 2B note labels remains outstanding. Production behavior has not changed.

## Local validation completed

- Functions: 241 passed, 1 skipped, 0 failed. The new note-visibility projection and compatibility cases passed (6/6).
- Web: 549 passed, 0 failed; production build passed.
- Mobile: 449 passed, 0 failed.
- Focused Firestore/Storage emulator integration: 84 passed, 0 failed, including job notes, offline notes, portal, estimates, invoice integrity, and Phase 2A alerts. The Firestore emulator logged a transient transaction-lock warning, but the suite completed successfully.
- Chromium browser test with synthetic emulator data: 1 passed. Representative captures: `test-results/phase2b-job-notes.png` and `test-results/phase2b-estimate-notes.png`. These ignored local test artifacts contain no production customer information.

Physical checks remain necessary for note-label legibility on the submitted iOS build's successor and for the critical-alert acknowledgment flow. No native build was initiated.
