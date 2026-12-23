# Route Logistics — SAT Correction Release 10

**Date:** December 22, 2026
**Findings:** RL-SAT-058 and RL-SAT-059 remain open pending physical acceptance.

## Root cause and correction

Release 9 retained a missing photograph and its dependent completion safely, but the visit screen offered no job-specific replacement or removal action. It also rejected changed completion details against the existing queued operation without offering a way to review and update that saved operation. The technician could therefore remain blocked while the server correctly kept the job Scheduled.

Photos and evidence now offers Retry upload, Replace with camera, Replace from gallery, and confirmed removal of a failed optional photo. Replacement first saves a new photo under the same authorized job, then retires the failed local entry. Removal verifies the photo is absent from the server if the original upload may have been attempted. Photos already uploaded, property-reference proposals, and photo IDs referenced by a service report cannot be removed through this recovery action. The original queue entry remains as a discarded audit record. A canceled picker leaves the failed photo intact.

Review and completion now shows the saved work summary, labor hours, notes, and photo failure count within the job. The technician can restore the saved details, update an unsynchronized completion, navigate directly to Photos, or return to My Work while retaining saved work. Updating an operation that may have reached the server requires a fresh authorized server read. If the server already completed the job, the update is refused. An unsubmitted operation retains its idempotency key; an attempted but unaccepted operation is superseded with a new key after server verification. The queue still sends photo evidence before completion and does not mark the job complete without server acceptance. Independent jobs continue to synchronize.

No Firebase API, authorization rule, web, financial, or shift-state change is part of this correction.

## Validation

The full mobile suite passed **501/501** tests. The integrated queue test captures offline evidence, saves completion offline, removes the local photo file, reconnects, replaces the photo, updates saved completion, synchronizes, and checks one accepted server completion with preserved work details and one uploaded photograph. Focused tests also cover retry, picker cancellation, explicit optional removal, required report evidence protection, server-accepted photo and completion rejection, attempted-but-unaccepted completion supersession, job-specific navigation, and safe exit. Final iOS JavaScript export and Android release APK build passed. Automated tests cannot prove the existing Theo Brooks iPhone file state or the physical camera and keyboard experience.

## Owner acceptance

Install Release 10 over the existing app without uninstalling or clearing data. Open Theo Brooks → Review and completion. Verify the saved work summary, then choose Recover photograph. In Photos and evidence, retry the failed photograph once; if the file is unavailable, use Replace with camera or Replace from gallery. If the photograph was optional, test the explicit removal confirmation instead. Return to Review and completion, verify all saved answers, and select Complete Visit or update the saved completion if details need correction. Confirm the app reports server acceptance and the web job becomes Completed. Confirm one photograph and one completion record. Test Cancel in the picker and Return to My Work with saved work preserved. Repeat a fresh offline photo and completion on Android. Keep RL-SAT-058 and RL-SAT-059 **open** until these checks pass.

## Build and release boundary

Mobile source only. iOS and Android physical builds are required; no app-store submission or backend deployment is authorized by this release. Build and install over the current app to preserve its queue. Do not clear app data. The owner's Mac mini can run `npm ci`, `npm run ios:prepare`, then build from `ios/*.xcworkspace` for the existing Workside team and bundle identifier. Android uses version **1.0.4 (13)**; the local APK is `routeLogisticsMobile/android/app/build/outputs/apk/release/app-release.apk` (77,897,097 bytes; SHA-256 `560840D31981B03AA2BD10DD98434170A753301A266D3A5A98E7E1E78F605A82`). iOS uses version **1.0.4 (11)**. The source commit is recorded in the completion report.
