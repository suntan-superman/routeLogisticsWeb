# Route Logistics — SAT Correction Release 7

**Date:** December 22, 2026

**Baseline:** `ac58194dec3e05d4aa43762f910290d9893f58c3`; Netlify `6b2aa00ad9a0d31626ccb9bb`
**Scope:** Four targeted acceptance corrections and evidence reconciliation

## Summary and disposition

| Finding | Cause | Correction | Owner acceptance |
| --- | --- | --- | --- |
| RL-SAT-054 | New-job form used today's date and fixed 09:00, even after that time passed | Choose the next full company-local hour within configured operating days/hours and default duration; skip closed dates | Awaiting focused web retest |
| RL-SAT-055 | Availability was shown but a confirmed conflict left submit enabled, allowing the save attempt to force focus back to Schedule | Disable submit only for the current confirmed conflict; preserve tabs, alternatives, entered values and server validation | Awaiting focused web retest |
| RL-SAT-056 | Manager job-detail projection omitted the saved `revisions` while owner projection included them; the UI treated the missing array as empty history | Include sanitized operational revisions in authorized manager job detail only; show load errors separately from empty history | Awaiting manager/owner comparison |
| RL-SAT-057 | Startup requested Firebase claims before restoring a cached workspace. On iOS, an unresolved network state could look online, leaving a valid local session unusable. React Query also paused cache reads offline after restart | Restore a recent same-UID cached workspace before token access when offline; treat unknown connectivity as offline, allow scoped cached reads, and revalidate on reconnect | Awaiting corrected physical iOS and Android builds |

The iOS-specific timing and network-state sequence is supported by source inspection and the owner's device observations; it is not a claim of a native Firebase persistence defect. An authenticated Firebase account, verified email, matching cached UID/tenant/role/membership and a server validation within 24 hours are required for offline recovery. Sign-out clears the session. Reconnection revalidates membership and assignment before queued writes are accepted. A 24-hour expiry requires a connection and leaves saved evidence on the device. The server continues to reject stale reassigned work with HTTP 403.

## Demonstration evidence preserved

Read-only production inspection identified these existing Bakersfield Pest Control — Demo jobs in tenant `OI6T23DbGGeGEGS4p849`:

| Purpose | Job ID | Current appointment | State |
| --- | --- | --- | --- |
| Manager history | `rl_booking_826119c738f2907fbeb7a6ea8a1c6717d4355fb83349dcc7d976e7b50476d343` | Dec 23, 11:30 AM, Marcus Reed | Scheduled; two revisions |
| Android offline acceptance | `rl_booking_8d85022188f91f6b1165dc54840221f661a1cb2ff8dc4dc3b42266164fc2a1ae` | Dec 22, 10:45 AM, Marcus Reed | Scheduled |
| iOS offline conflict | `rl_booking_b21251f9f0a440f44fd22c4c01a526a6d619d6df87f242fd9f21f440be60ddf1` | Dec 22, 10:45 AM, Elena Park | Scheduled; one revision |

No production job, customer, photograph, invoice, payment or membership was changed for Release 7 verification. The separate Maya Ellis estimate appointment is not the manager-history job. Preserve the existing $75 paid Maya Ellis invoice, $150 issued Cedar Market balance and $75 Theo Brooks draft.

### Retained iOS conflict note

The rejected `job` operation retains its original `patch.notes` in the account- and tenant-scoped device queue. **Saved Work → Details** displays the saved note under **Your saved change**, including the server's rejection. `readWorkNoteDraft` can also recover the text from the draft store or queue. The technician cannot submit it to the job after reassignment; authorized management must decide any manual disposition. **Discard this local change** marks it discarded and removes it from normal review/retry, so the owner should review or copy the text before discarding. The owner's specific note content has not been inspected or discarded by this release.

## Validation and security

The scoped manager projection returns only job revisions for the requested, authorized job; list projections and technician projections contain no revisions. Existing `rlReadWorkspace` tenant/job authorization remains in force. Firestore rules are unchanged. The job editor still performs authoritative scheduling validation on save. Offline queues, original evidence timestamps, assignment/version checks and duplicate protection remain unchanged.

The source changes are in `functions/workData.js`, the web job form, appointment default and availability components, the Job Details history panel, mobile session/work-query/offline startup modules, the Home and Schedule cached-assignment labels, and `routeLogisticsMobile/app.json`. Tests cover projection boundaries, company-local future defaults, conflict navigation, offline restart/reconnect and sign-out. Release 6 owner evidence and formal partial-case status are recorded in the reconciliation and execution documents.

| Suite | Result |
| --- | --- |
| Web lint | PASS |
| Web unit/integration | 608 passed |
| Functions | 263 passed, one existing skip |
| Mobile | 482 passed |
| Production web build | PASS outside restricted file sandbox |
| Expo dependency check and iOS/Android JavaScript exports | PASS |
| Focused browser overlap navigation and manager History | PASS |
| Firestore/Storage emulator | 631/632 passed on initial full run; sole failure was an outdated manager-History expectation. Corrected assertion passed in focused emulator rerun (10/10). Final GitHub CI rules job passed. |
| Browser smoke | 21/21 passed |
| Auth/Firestore/Functions end-to-end | 6/7 passed locally on two runs; the customer-stamping trigger missed the existing 30-second emulator deadline. This path is unchanged by Release 7; the final GitHub CI end-to-end job passed on Linux. |

## Mobile installation and owner retest

The source candidate is version **1.0.4**, iOS build **8**, Android code **10**. The installed device versions cannot be read remotely; record each device's **Settings → About** after installation. Shared authentication and cache code changed, so both phones need a new local build. Preserve the same bundle IDs and install over the existing apps without clearing data.

On the Mac mini:

```sh
cd /path/to/routeLogistics
git pull --ff-only origin main
cd routeLogisticsMobile
npm ci
npm run ios:prepare
npm run check:local-build -- --native
open ios/*.xcworkspace
```

In Xcode select the Route Logistics app target, Workside Software LLC team `AXCZ2G99P6`, bundle `com.worksidesoftware.routelogisticsapp`, the connected iPhone, then **Run**. Confirm 1.0.4 (8) in About. For a local Android test APK on Windows, regenerate the ignored native project from current Expo config before building, so its `versionCode` becomes 10:

```powershell
Set-Location C:\Users\sjroy\Source\routeLogistics\routeLogisticsMobile
npm ci
npx expo prebuild --platform android --no-install
Set-Location android
.\gradlew.bat assembleRelease
```

The APK is `routeLogisticsMobile/android/app/build/outputs/apk/release/app-release.apk`. Verify package `com.workside.routelogistics`, version 1.0.4 and code 10 before installing over the existing app. This local release APK uses the repository's existing local Android signing configuration; it is for physical acceptance, not store submission. Do not uninstall the app while pending work is stored on the device.

Local Android `assembleRelease` passed after native regeneration. The inspected APK has package `com.workside.routelogistics`, version **1.0.4**, code **10**, size **77,878,653 bytes**, and SHA-256 `559C56AEBE2E2F4DACCA34EBC5628B96A5AFCEA395608FA3F4B2A547D9EBD63F`. It has not been installed on the owner's phone. iOS native compilation must occur on the Mac mini.

Minimum owner regression: open a fresh assigned job online; disconnect, save a note and photo, terminate/reopen offline, verify the cached assignment and continue working, reconnect and confirm one server copy with original timestamps. Repeat a shorter Android restart check. On web, verify future defaults, conflict form navigation and the manager's two existing job changes. Do not approve or discard the Priya conflict operation merely to retest. Physical acceptance is still pending.

## Release and rollback

Production source commit: `3805b9e9ff57ee8e39c7a18df9dea7c12aac925d`. Netlify published production deployment `6b2ad2008c9eb0b8a52feb1b` from that commit in `ready` state. The homepage returned HTTP 200. Firebase `rlReadWorkspace` revision `rlreadworkspace-00024-qel` serves 100% of traffic; an unauthenticated callable request returned HTTP 401. No Firestore or Storage rules changed. [GitHub CI run 51151643925](https://github.com/suntan-superman/routeLogisticsWeb/actions/runs/51151643925) passed web, mobile, browser smoke, rules, Functions and end-to-end checks. The optional browser-full job was skipped by workflow configuration. Authorized manager History and iOS offline restart still require owner device acceptance.

Roll back the web to the preceding ready Netlify deployment `6b2aa00ad9a0d31626ccb9bb` and `rlReadWorkspace` to prior revision `rlreadworkspace-00023-seq` if necessary. Revert the source commit for a new mobile candidate; previously installed mobile builds are not changed by the web or Function deployment. Do not roll back by deleting demonstration evidence.

Formal SAT remains partial. The complete outstanding case list is in [remaining owner acceptance](ROUTE_LOGISTICS_REMAINING_OWNER_ACCEPTANCE_CHECKLIST.md). The four corrections improve owner demonstration readiness; commercial pilot readiness still requires physical iOS offline restart acceptance, the other listed formal gates, and separate Auth/media recovery custody acceptance.
