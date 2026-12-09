# Phase 2C local release inventory

Status: local only. Phase 2A and 2B are documented separately in [their inventory](PHASE_2A_2B_LOCAL_RELEASE_INVENTORY.md). No commit, push, deployment or native build has occurred for Phase 2C. Production remains on the submitted iOS application's backend contract while Apple review is pending.

## Phase 2C changes

| Boundary | Files and behavior |
| --- | --- |
| New backend | `functions/qualifications.js` defines tenant-scoped catalog, member qualifications, service requirements, assignment checks, future-assignment attention, audit history and callable actions. `functions/index.js` exports `rlQualifications`. |
| Shared scheduling | `functions/scheduling.js` applies eligibility to manual scheduling, reassignment, rescheduling, automatic assignment and scheduling checks. `functions/recurring.js` carries service category into generated jobs and plans. |
| Management UI | `routeLogisticsWeb/src/components/QualificationSettings.jsx` manages catalog, service requirements, team records and future-assignment review. `routeLogisticsWeb/src/pages/CompanySetupPage.jsx` places it in Services and Team. `routeLogisticsWeb/src/components/{JobFormModal,TechnicianAvailability}.jsx`, `routeLogisticsWeb/src/pages/ServicePlansPage.jsx`, and `routeLogisticsWeb/src/services/schedulingService.js` carry service identity to eligibility checks. |
| Tests | `functions/qualifications.test.js`; `tests/qualifications.integration.test.js`; `tests/browser/qualifications.spec.js`. |

`functions/index.js`, `functions/recurring.js`, `routeLogisticsWeb/src/components/JobFormModal.jsx`, `routeLogisticsWeb/src/pages/CompanySetupPage.jsx`, and `routeLogisticsWeb/src/pages/ServicePlansPage.jsx` contain mixed Phase 2A/2B/2C or earlier local edits. Review individual hunks before any phase-specific commit. Leave `debug.log` and other unrelated files untouched.

## Stored records and access

Catalog: `rlQualifications`; staff records: `rlStaffQualifications`; service requirements: `rlServiceQualificationRequirements`; immutable audit entries: `rlQualificationAudit`. Every record carries `companyId`. Direct Firestore client access is denied by existing rules; management actions run through `rlQualifications` with `jobs.assign` capability and company validation. Credential references and internal management notes are not included in scheduling responses or customer-facing projections.

Required qualifications are checked for the appointment's date; category and specific-service requirements both apply. Externally issued credentials must be marked management-verified, which records an internal review but does not assert legal certification. Ineligible new assignments return a concrete reason; automatic recurrence can retain the occurrence unassigned for management attention. Existing completed jobs are not rechecked or changed. The explicit future-attention action is read-only, paged in batches of 100 jobs, and does not cancel or reassign appointments.

## Submitted iOS compatibility and release order

The submitted iOS candidate (1.0.3 build 5, source `9b3630460a7d0f9254367c81545ee1664d7a9184`) does not call the new qualification endpoint. Its existing assigned-job read and arrival/work/photo/departure/completion calls remain unchanged. Assignment requirements affect *new or changed* assignments only; existing assigned jobs remain usable by the old client. Services with no configured requirements use the previous scheduling path. Phase 2A remains the separate blocker: critical-alert acknowledgement cannot be performed by the submitted app. Release a compatible mobile client before deploying Phase 2A enforcement; do not bypass safety acknowledgement for old clients. Deploy qualification data/API and scheduling changes together after that gate and verify with the accepted mobile version.

## Local validation and recovery check

- Pure qualification tests: 5 passed, including combined category and service requirements.
- Qualification Firestore emulator integration: 3 passed, including 101 future jobs over two pages.
- Focused Firestore/Storage emulator regression: 80 passed, 0 failed.
- Functions: 246 passed, 1 skipped; web: 549 passed; mobile: 449 passed; web production build passed.
- Chromium management UI browser test passed with synthetic emulator data. Representative screenshots: `test-results/phase2c-qualifications-services.png` and `test-results/phase2c-qualifications-team.png` (ignored local artifacts).
- One read-only managed-backup list on November 24, 2026 in `nam5` returned no completed backup. A scheduled policy is not proof of a restorable backup; the isolated restore drill remains blocked by backup availability.

Physical iOS/Android validation and management UI screenshot review remain required before release approval. No production customer, financial, reviewer, or service data was touched.
