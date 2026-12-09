# Phase 3 Property Intelligence — local release inventory

Status: **implemented and validated locally; not committed or deployed**. The Phase 2 and Apple review deployment hold remains in force. This inventory separates Phase 3 from the pre-existing Phase 2A–2D and marketing edits in the same working tree.

## Property model and visibility

- Existing `customers/{customerId}.serviceProperties[]` IDs remain authoritative. New material application records copy the job's `servicePropertyId`; job photos and property references retain the job and customer identifiers. No duplicate property collection or historical address-matching migration was added.
- A primary legacy address can appear as `legacy-primary`, but historical visits without an explicit property ID are omitted from property history. The UI says when that link is unavailable.
- Property access instructions, alerts, photos, service notes, and materials are internal. The new `rlPropertyProfile` callable requires active company membership. Management can access properties in its company; a technician must present an assigned job explicitly linked to that exact customer and property. Cross-company reads and writes are denied.
- Management-uploaded references are approved immediately. Technician proposals reuse the existing job photo object and remain proposed until management reviews the image and approves it. Archiving hides the reference from normal views but retains job evidence. `rlJobPhoto` rejects deletion when a reference points to the photo.
- The mobile app uses the existing scoped offline cache for a job's profile and caches at most three approved JPEG references on device. It shows when information is cached. Photo proposal intent is stored with the existing durable photo operation and uses the same operation ID after upload; a proposal failure remains retryable. Explicit account deletion removes only that account's private reference-image cache.

## Phase 2D communication safeguard

- Appointment SMS confirmation and pre-visit reminders now require a scheduled job with no `rescheduleRequired` or `schedulingAttention` flag at both enqueue and delivery. A held recurring occurrence cannot be presented to the customer as confirmed. Existing global SMS enablement, consent, suppression, and provider checks remain in place.
- No automatic customer appointment email or customer push producer exists in the current Functions code. Native job push targets assigned staff, not customers. This audit must be repeated if a customer appointment email/push channel is added later.

## Phase 3 file inventory

| Area | Files | Purpose |
| --- | --- | --- |
| Cloud Functions | `functions/propertyProfile.js` (new), `functions/index.js`, `functions/jobPhotos.js`, `functions/workData.js` | Tenant-scoped profile/photo API, callable export, evidence retention, stable material property ID. `index.js` and `workData.js` contain earlier Phase 2 edits; stage only Phase 3 hunks if a separate release is approved. |
| SMS safeguard | `functions/sms.js`, `functions/sms.test.js` | Held occurrence exclusion and regression test. |
| Web | `routeLogisticsWeb/src/components/PropertyProfile.jsx` (new), `routeLogisticsWeb/src/pages/CustomerManagementPage.jsx`, `routeLogisticsWeb/src/pages/JobManagementPage.jsx`, `routeLogisticsWeb/src/pages/DispatchPage.jsx`, `routeLogisticsWeb/src/services/photoService.js` | Five focused tabs, profile entry points, management photo review and upload. The three pages contain earlier work; stage only Phase 3 hunks. |
| Mobile | `routeLogisticsMobile/components/PropertyProfileMobile.js` (new), `routeLogisticsMobile/components/JobWorkflow.js`, `routeLogisticsMobile/components/JobPhotos.js`, `routeLogisticsMobile/services/offline.js` | Assigned-job profile, bounded offline cache, optional photo proposals, workflow back navigation. These files contain earlier Phase 2 edits; stage only Phase 3 hunks. |
| Tests | `tests/propertyProfile.integration.test.js` (new), `tests/browser/property-profile.spec.js` (new), `tests/browser/support/fixtures.js`, `routeLogisticsMobile/scripts/jobWorkflow.test.js`, `routeLogisticsMobile/scripts/jobCompletion.test.js`, `routeLogisticsMobile/scripts/accountDeletion.test.js`, and six existing web UI mock suites | Authorization, property isolation, history pagination, photo proposal/retention, scoped cache cleanup, visual and offline regression coverage. |

## Release dependencies and limitations

1. **Backup:** production Storage Transfer currently includes selected `rl*` prefixes but **does not include `rlPropertyReferences/`**. Extend its source prefix list and verify a completed copy before accepting new permanent uploads in production. Do not modify the transfer during local development.
2. Deploy `rlPropertyProfile` and the changed `rlJobPhoto`, `rlRecordApplication`, SMS producer/worker/scheduler functions as one reviewed release, with the web application and a later native mobile build. Review the final dependency graph and Phase 2 hold first. No Firestore rules/index change was required by the tested queries. The new Storage prefix is server-only; existing catch-all Storage rules deny direct client access.
3. The currently submitted iOS build never calls `rlPropertyProfile` and does not require the new response fields. Existing job, photo, visit, and completion callable contracts are unchanged. The new mobile profile and photo proposal controls require a native app update before users can access them.
4. History queries scan bounded pages of explicit links. The overview uses the existing company/customer/date index for recent jobs. Mixed legacy address records are intentionally excluded. An unusually large multi-property customer may require several pages; no entire-history read occurs on mobile job load.
5. Physical mobile acceptance, private photo display on a device, and production backup verification remain outstanding. No production records, Apple reviewer data, customer messages, or native builds were touched.

## Local visual artifacts

Synthetic browser screenshots are in `test-results/property-profile-property--a4ef2--desktop-and-mobile-layouts-chromium/` after running `node scripts/run-browser-tests.js tests/browser/property-profile.spec.js --reporter=line`. They contain only emulator fixture data and are ignored by Git. A physical iOS/Android screenshot remains a release acceptance item.

## Local validation, November 24, 2026

- Mobile: 451/451 tests passed, including account-scoped reference cache cleanup and offline photo proposal restoration. A follow-up focused run passed 103/103 after the final cache-path hardening; all four affected mobile JavaScript files passed Babel transformation. No native build was run.
- Functions: 28 root tests passed; 251/252 Functions package tests passed with one pre-existing skip and no failures.
- Web: 550/550 tests passed; production build passed.
- Firestore emulator: 21/21 Phase 2A, 2C, 2D, and property-profile regression tests passed; the additional service-history paging case passed in a focused rerun (5/5).
- Chromium synthetic browser scenario: 1/1 passed at desktop and narrow-screen widths, with light and dark screenshots.
