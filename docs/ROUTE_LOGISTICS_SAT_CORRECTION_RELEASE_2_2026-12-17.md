# Route Logistics — System Acceptance Correction Release 2

**Date:** December 17, 2026

**Scope:** Eight web corrections and acceptance reconciliation.
**Mobile baseline:** iOS and Android 1.0.4 (7), accepted by the owner; mobile source and binaries are unchanged.

## Owner acceptance carried forward

The owner passed RL-SAT-015 through RL-SAT-020 on both physical devices and then completed two additional synthetic service appointments. Web showed both as completed with the expected prices. Earlier owner-observed web checks are recorded in [Correction release 1](ROUTE_LOGISTICS_SAT_CORRECTION_RELEASE_2026-12-17.md). These are scenario observations, not blanket completion of the formal acceptance register.

## Web corrections

| ID | Result and cause |
| --- | --- |
| RL-SAT-022 | Customer Overview now reads a tenant-scoped, authorized job summary. The previous customer aggregate fields were stale or absent. “Recorded appointments” counts retained associated jobs across properties, including cancelled history; deleted jobs are excluded. “Last completed service” uses the latest completed job date. Loading, unavailable, and no-completed-service states are separate. |
| RL-SAT-023 | Removed the independent 30-pixel Syncfusion time-cell CSS override that compressed the gutter and event grid inconsistently. The supported Scheduler scale now positions appointments, durations, and the current-time line together. |
| RL-SAT-024 | The operational dispatch map now shows only on-duty technicians with current GPS fixes. Previously retained last-known locations could appear as live markers after a shift ended. Historical Location History and stored fixes are unchanged. |
| RL-SAT-025 | Replaced Google Maps map-only fullscreen with one application-managed fullscreen workspace. The existing map instance and Job Details panel remain together; marker changes, close, Escape, and exit retain context. |
| RL-SAT-013 | Verified initial fit, filter/date fit, resize refit, scoped map-height persistence, and user pan/zoom protection in existing logic and focused tests. No map service or algorithm change. |
| RL-SAT-002 | Reassign/Reschedule now uses the shared duration formatter. The related appointment-change confirmation uses the same formatter. Stored duration is unchanged. |
| RL-SAT-005 | Property selector, add/edit/default controls and Property Profile are grouped under Properties with one managed selection. Administration retains lifecycle/archive; Overview no longer repeats name and status beneath the persistent header. |
| RL-SAT-006 | Team tab counts active staff, the company owner, and pending invitations separately from authoritative membership records. No memberships or roles were changed. |

## Read-only synthetic production baseline

For **Bakersfield Pest Control — Demo** (`OI6T23DbGGeGEGS4p849`), a read-only production query on December 17 found 7 customers, 8 saved service properties, 3 active technicians, 15 jobs (8 completed, 7 active), $835 completed job value, 7 completed billable jobs awaiting an active invoice ($760), 3 draft invoices, and 0 on-duty technicians. Maya Ellis has 3 recorded appointments across her properties; the latest completed service date is **December 17, 2026**. The counts match the owner's expected baseline. No records were altered.

## Automated validation

- Web unit/UI tests: **595 passed**.
- Functions unit tests: **261 passed, 1 skipped**.
- Focused Firestore emulator authorization tests: **10 passed**; customer activity includes cross-tenant and technician denial.
- Syncfusion Calendar browser suite: **3 passed, 1 license-only check skipped**. The position test measures actual rendered grid, event duration, and current-time geometry at 1366 × 768 and 1920 × 1080 in Day, Week, and Work Week.
- Focused customer/dispatch browser suite: **3 passed**.
- Dispatch map UI tests: **8 passed**; one map instance and fullscreen details.
- Map preference persistence test: **passed** across remount and tenant switch.
- Web lint and production build: **passed**. The existing large-chunk build advisory remains informational.

## Deployment evidence

Release source commit `fb3e4afabf9b96f52c91865e6243db04aa6ac231` was pushed to `origin/main`. Netlify deploy `6b2468785d1ef604e770d798` reached **ready** and published that commit. Production `/`, `/customers`, `/dispatch`, `/calendar`, `/company-setup`, and `/login` returned HTTP 200. The served customer, dispatch, company settings, and job form bundles returned HTTP 200 and contain the new release controls; the job form bundle no longer contains `hour(s)`.

Later documentation-only deployments `6b24693e971e1f425c41680d` (`ea009bf`) and `6b2473cf1c5c357467a93c01` (`1d59cc1`) were intentionally canceled because no content changed in Netlify's web base directory. The owner confirmed the initialization log states “Canceled build due to no content change” and “No changes detected in base directory. Returning early from build.” These cancellations require no retry or application change. Deploy `6b2468785d1ef604e770d798` remains the accepted serving baseline.

Only `routelogistics:rlReadWorkspace` was deployed on Firebase. Cloud Run revision `rlreadworkspace-00023-seq` is **Ready** and receives **100%** of traffic. An unauthenticated production customer-activity request returned **HTTP 401**. No security rules, indexes, other Functions, or mobile binaries were deployed. Authorized and cross-tenant behavior passed the focused Firestore emulator suite; the owner must still confirm the authenticated customer summary in the web regression.

## Owner web regression (10–15 minutes)

1. Open Maya Ellis: expect 3 recorded appointments and Dec 17 last completed service; inspect both properties.
2. In Calendar Day, Week, and Work Week, compare 9:00 and 11:00 events, card heights, and the current-time line to the time gutter.
3. With all technicians off duty, Dispatch should show no live technician marker. Job markers remain.
4. Open a job marker, enter fullscreen, switch markers, close details, and exit fullscreen.
5. Confirm normal map fits the selected jobs; resize it, reload, and confirm the height persists. Pan deliberately and confirm routine refresh does not reset the view.
6. Open Reassign/Reschedule and verify a one-hour duration reads “1 hour”.
7. In Customer Details, check property add/edit/default actions under Properties and lifecycle controls under Administration.
8. In Company Setup → Team, expect 4 staff members, 1 company owner, 0 pending invitations for this demonstration company.

## Formal acceptance still open

The [55-case execution register](ROUTE_LOGISTICS_ACCEPTANCE_TEST_EXECUTION_CHECKLIST.md) has no complete case-level signoff. Remaining IDs are **W01–W24, M01–M15, X01–X10, and S01–S06**. Reuse accepted owner observations for the corresponding steps rather than repeating them. Particularly outstanding are **M11/X09 offline recovery**, **X07–X08 customer document and payment flows**, and **S01–S06 role, media, financial and session security**. Case-level results must be entered per applicable platform before formal acceptance.

No mobile builds, app-store submissions, real customer communications, payments, or demonstration-data mutations were part of this release.
