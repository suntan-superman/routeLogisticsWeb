# Route Logistics — SAT Correction Release 8

**Date:** December 22, 2026
**Scope:** RL-SAT-057, offline active-shift restoration on iOS and Android
**Source baseline:** `e81f40cc302c99ec2718d4fe88ca5240973d1f47`

## Finding and root cause

Owner testing of iOS 1.0.4 (8) and Android 1.0.4 (10) confirmed that both apps restored identity, workspace, cached assignments and saved evidence after an offline process restart, but displayed **Check Status** and blocked further work entry. The shared duty-state path caused this: Start Shift persisted an authorized shift ID, tracking session, consent, account scope and expiry in the existing `rl-work-tracking-v1` device record. After a process restart, `load()` restored that metadata but left the in-memory `view.shift` empty. `WorkLocation` skipped the server status query while offline. `JobWorkflow` correctly requires `view.shift.status === 'on-duty'`, so the missing in-memory shift made the visit read-only.

The earlier Android acceptance was valid, but the recorded evidence does not show whether its process stayed alive or it obtained server duty status before disconnecting. The previous source did not reconstruct an active shift from durable metadata on a cold offline start. Release 7 made cached workspace and assignment restoration work on both platforms, revealing this separate shared shift-state gap. No native iOS or Android persistence fault was established.

## Correction

`restoreOfflineWorkShift` now reconstructs only a previously verified, unexpired active shift from the existing persisted tracking record after the authenticated offline workspace has loaded. It requires the same Firebase UID, verified email, company, role and membership, tracking consent, a stored server shift and tracking session, current foreground location permission, and a workspace verification timestamp within 24 hours. It does not create a server shift. The Home duty control labels this state **On Duty · Offline**. A later successful server status read replaces the cached state; an ended or revoked shift removes duty access. Network failure alone leaves the eligible cached state available.

End Shift clears durable tracking consent before any network request and now marks duty as ending immediately, so a failed offline end cannot leave work controls falsely On Duty. The existing retry path remains available after reconnection. Sign-out, account switching, tenant isolation, shift expiry, assignment checks, critical-alert checks, offline queue retention, and server-side authorization remain in force. Stale assignment updates are still rejected by the server and preserved locally for review.

## Changed components

- `routeLogisticsMobile/services/workTracking.js`: scoped offline shift hydration, cached/server source, and immediate End Shift duty restriction.
- `routeLogisticsMobile/components/WorkLocation.js`: offline hydration trigger and clear duty label.
- `routeLogisticsMobile/scripts/workTracking.test.js`: process-restart and negative-scope regressions.
- `routeLogisticsMobile/app.json`: iOS build 9, Android code 11; version stays 1.0.4 and application identifiers remain unchanged.
- Acceptance execution, reconciliation and remaining-owner checklists: RL-SAT-057 remains open pending physical testing.

## Validation

| Check | Result |
| --- | --- |
| Focused work-tracking tests | 32/32 passed |
| Full mobile regression suite | 485/485 passed |
| Expo dependency check | Passed |
| Separate iOS and Android JavaScript exports | Passed |
| Android release APK | `assembleRelease` passed; package `com.workside.routelogistics`, 1.0.4 code 11 |
| GitHub CI | [Run 51189272879](https://github.com/suntan-superman/routeLogisticsWeb/actions/runs/51189272879) passed on application commit `593866b3be7d4878db4ac336d026e6e18ac91d98`: mobile, web, browser smoke, Functions, Firestore rules and e2e. Browser-full was skipped by the existing workflow. |
| Physical iOS and Android acceptance | Pending owner installation and testing |

The focused test starts a shift online, persists it, constructs a fresh application instance from the saved device record, blocks token/network status calls, verifies **On Duty · Offline** and a working duty guard, then checks that an authoritative off-duty response replaces it. Negative cases reject missing, ended, foreign-user, foreign-tenant, expired-authorization, signed-out and permission-revoked state. Existing offline queue and server tests cover original evidence timestamps, duplicate prevention and stale assignment rejection; this release does not alter those modules.

## Local builds

The Android release APK is at `routeLogisticsMobile/android/app/build/outputs/apk/release/app-release.apk` (77,881,029 bytes). Metadata reports package `com.workside.routelogistics`, version 1.0.4 and code 11. SHA-256: `13C70C84DA96D12C59B43CF4BEC873255FB16BB230291D0F4D31EE41FCE438AF`. Install it over the existing app without clearing data.

On the Mac mini, build iOS locally from the final pushed commit:

```sh
cd /path/to/routeLogistics
git pull --ff-only origin main
cd routeLogisticsMobile
npm ci
npm run ios:prepare
npm run check:local-build -- --native
open ios/*.xcworkspace
```

In Xcode, select the Route Logistics app target, Workside Software LLC team `AXCZ2G99P6`, bundle `com.worksidesoftware.routelogisticsapp`, and the connected iPhone, then **Run**. Verify **1.0.4 (9)** in Settings → About. Do not uninstall the prior app or clear local storage while pending work exists. Do not submit the build to Apple or Google before owner acceptance.

## Minimal physical owner regression

On each platform: connect, sign in, start a shift and open an assigned synthetic job; disconnect, save work and a photo; terminate and reopen offline; confirm cached assignment, saved evidence and **On Duty · Offline**; add another note or checklist answer and a permitted visit event; reconnect; confirm one synchronized server copy with original timestamps. Separately verify that no shift, End Shift, sign-out and an expired offline authorization block editing. Preserve the Priya Shah rejected note and verify that a reassigned job still rejects stale writes.

RL-SAT-057 and formal M11/M12/X09 remain **PARTIAL** until both physical builds pass. No backend, web, rules, index, or store deployment is required. Commercial pilot readiness remains blocked by this physical acceptance and the other independently listed formal and recovery gates.
