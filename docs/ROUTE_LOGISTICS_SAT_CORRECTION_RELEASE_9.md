# Route Logistics — SAT Correction Release 9

**Date:** December 22, 2026
**Finding:** RL-SAT-058, iOS queued photo recovery and completion synchronization
**Baseline:** `8d3b1510ed44cee93312d9a28bcf6045e3ec3070`

## Confirmed source defects and limits of device evidence

The mobile queue stored each photo as an absolute iOS Documents URI. Its upload worker later read that URI directly, without checking whether it still existed or resolving it against the current app container. A changed native container can make that reference stale. Source inspection also found that the queue deliberately drained all non-photo operations before photos, allowing a completion to reach the server before its earlier saved photo. The owner-observed `readAsStringAsync` / `File is not readable` failure confirms that the saved URI cannot currently be read; the available screenshots do not establish whether the original file still exists elsewhere in the current iPhone Documents directory or was lost during capture, copying, or an upgrade. No device data was erased or modified during this investigation.

## Correction

New photo operations retain `rl-photos/<operation-id>.jpg` and resolve it beneath the current Documents directory. A historical absolute URI is accepted only when it names the exact same operation-ID file under `Documents/rl-photos`; the worker checks the matching current location first, then that original exact path. It checks file existence before reading and reports a clear missing or unreadable-photo message. No broad filesystem search or cross-job matching occurs. The original queue ID, job, tenant scope, capture metadata and upload idempotency key stay unchanged.

For a job's queued completion, the worker now uploads that job's earlier saved photographs first and holds completion while any remain unsynchronized. Independent jobs continue to drain. The server still decides whether completion is valid; the mobile queue does not manufacture evidence or mark a job complete. A failed photo remains in Saved work with explicit retry and discard confirmation. If the file is genuinely absent, the technician must review it and capture a replacement through the existing photo flow; discarding the missing entry requires an explicit action. The owner should not discard the Theo Brooks entry before checking whether the existing file recovers.

Previously retained raw native file errors are shown as recovery guidance in Saved work and photo views, without rewriting the retained queue record. Release 8 shift restoration, authorization, assignment conflicts and the Priya Shah rejected note are unchanged.

## Scope and validation

The change is in shared mobile media and queue code, so both next physical builds are required: iOS **1.0.4 (10)** and Android **1.0.4 (12)**. No web, Firebase or native API change is required. Files changed: `routeLogisticsMobile/services/offline.js`, photo/status UI components, mobile completion integration tests, `app.json`, and the Release 9 acceptance documents.

| Check | Result |
| --- | --- |
| Focused photo/completion integration suite | 58/58 passed |
| Full mobile regression suite | 493/493 passed |
| iOS and Android JavaScript exports | Passed |
| Android release APK | `assembleRelease` passed; 1.0.4 code 12 |
| GitHub CI | [Run 51197590932](https://github.com/suntan-superman/routeLogisticsWeb/actions/runs/51197590932) passed on application commit `bfd507b3476d5401ea4b802c9686fabdfc5a5d2a`: mobile, web, browser smoke, Functions, Firestore rules and e2e. Browser-full was skipped by the existing workflow. |
| Physical owner acceptance | Pending |

The focused suite covers restart, container relocation, historical absolute URI recovery, missing media, interrupted upload retry, stable upload ID, dependent completion, unrelated work, and historical error presentation. Existing tests cover assignment conflict retention and offline shift restoration.

## Physical builds and owner check

Android APK: `routeLogisticsMobile/android/app/build/outputs/apk/release/app-release.apk` (77,883,481 bytes). Package `com.workside.routelogistics`, version 1.0.4, code 12. SHA-256: `B231C7EBA5181FBDCB292A475260355411A8D16803D5764E46DB576BEA1BFFA8`. Install over the existing application without clearing data.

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

Select Workside Software LLC team `AXCZ2G99P6`, bundle `com.worksidesoftware.routelogisticsapp`, the connected iPhone, then Run in Xcode. Do not uninstall the old app, clear app data, or submit a store build.

On iOS, open Saved work for the Theo Brooks appointment before retrying. Confirm the old photo either displays/retries successfully with its original operation or remains explicitly marked missing. If missing, retain it for review; capture a new authorized photo if available and use the existing explicit discard confirmation only after reviewing the missing entry. Confirm pending completion reaches the server once only after required evidence succeeds and web agrees. Repeat a fresh offline photo, restart, reconnect and completion on both iOS and Android. Confirm unrelated jobs still synchronize and the prior intentional reassignment conflict remains rejected. RL-SAT-058 remains **open** until these physical checks pass.
