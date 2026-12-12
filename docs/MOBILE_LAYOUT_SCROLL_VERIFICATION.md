# Mobile layout and scrolling verification

Date: December 12, 2026. Scope: the React Native application on local `main`. This is an implementation and acceptance record, not a claim of universal physical-device acceptance.

## Root causes and correction

The Work shift overlay used percentage height limits on several nested views, followed by a `ScrollView` with `flexShrink: 1`. On a short viewport the scroll body could collapse to zero height while the header remained visible. The same pattern affected the shared action dialog. Both now measure the available overlay and header heights and give the body a numeric maximum height. The header remains outside the scrolling body. A physical Android run also exposed a pooled React Native layout event being read inside a deferred state update; the measured height is now copied synchronously.

Ordinary retained pages could keep a scroll offset after a tab switch, keyboard dismissal, or shorter refreshed content. Shared bounded scrolling now measures the viewport, content and offset and clamps an invalid offset. The shared keyboard-aware view uses the same clamp. Extra safe-area bottom padding inside a view already bounded by the safe-area screen was removed. Legacy modal height constraints and a nested customer-list scroll were corrected. Native full-size photo viewing now uses a safe-area container. Existing form state, shift policy, routing, backend calls, offline queues, and authorization are unchanged.

## Verification key

- **A**: physically exercised on a connected Android release build, with repeated top/bottom scrolling and populated content visible. This does not imply every form submission was exercised.
- **U**: automated component or service tests cover behavior; physical view not exercised.
- **B**: platform JavaScript export/bundle completed; physical view not exercised.
- **P**: physical acceptance still required.
- **N/A**: the flow is unavailable to the test technician role.

The connected Android device was a normal-size phone and was also temporarily set to a 900 × 1600 viewport for the Work shift test; its original display size was restored. Only authorized read-only navigation was used. No shift was started or ended, no customer data changed, and no photos were uploaded. iOS physical checks remain **P** because no iOS device or simulator is available in this environment. An iOS JavaScript export is a **B** result, not a visual pass. Screenshots captured during device inspection are local ignored test artifacts because they contain private operational data.

## Screen inventory and results

This inventory follows `App.js` and `WorkspaceScreen.js` navigation, their field/management modes, and the reachable child views and native modals. “Shared correction” means the screen inherits `BoundedScrollView` or the bounded `KeyboardAwareScrollView`; rows name additional changes where relevant.

| Screen or modal | Layout component | Defect and correction | iOS | Android | Method and remaining acceptance |
| --- | --- | --- | --- | --- | --- |
| Startup/loading and session error | `GlassScreen`, bounded scroll on error | Error actions can fit short viewports | B/P | U/P | Code inspection and bundle; exercise expired session and retry physically |
| Login, password recovery, email code, biometric entry | `KeyboardAwareScrollView` | Shared offset clamp and no duplicate safe-area padding | B/P | U/P | Auth tests; keyboard, error and return navigation need device pass |
| Get started, personal signup, email verification | `BoundedScrollView` / keyboard-aware view | Short and long registration content bounded | B/P | U/P | Bundle and source inspection; registration and verification device pass pending |
| No-company access and service selection | `BoundedScrollView` | Error/selection content remains scrollable | B/P | U/P | Bundle and source inspection; account state needed for device pass |
| Field Home | `BoundedScrollView` | Retained offset clamp | B/P | A | Repeated scrolling and job opening; refresh and empty state pending |
| Work shift and location permissions | measured overlay, `BoundedScrollView` | Zero-height body and pooled layout event fixed | B/P | A | Off-duty controls, repeated open/scroll, narrow viewport; on-duty End shift, policy and reopened status **P** |
| Schedule Day, Week, Month | `BoundedScrollView` | Retained offset clamp | B/P | A | Switched periods and scrolled each; empty/loading variants **P** |
| Route and navigation | `BoundedScrollView` | Retained offset clamp | B/P | A | Repeated scrolling; live route navigation action **P** |
| Settings, account and deletion controls | `BoundedScrollView` | Bottom controls remain reachable | B/P | A | Scrolled to bottom, keyboard shown/dismissed; deletion intentionally not executed |
| Field Estimates | Existing screen layout | No confirmed defect; shared overlays apply | B/P | U/P | Estimate tests; management authorization needed for full physical pass |
| Job loading/error/denied states | Workspace `GlassScreen` and inline notice | No confirmed defect | B/P | U/P | Access tests; denied and offline physical variants pending |
| Visit overview and job details | `JobWorkflow` shared bounded stage area | Retained scroll corrected through shared view | B/P | A | Opened completed baseline job read-only; shorter/longer live job variants pending |
| Visit: Arrival | Shared workflow stage scroll | Clamp after stage/content changes | B/P | A | Repeated top/bottom scroll; submitting arrival intentionally not repeated |
| Visit: Work details | Shared workflow stage scroll | Clamp after stage/content changes | B/P | A | Repeated scroll; editing and keyboard validation **P** |
| Visit: Photos and evidence | Shared workflow stage scroll | Clamp after photo state changes | B/P | A | Repeated scroll; camera/gallery and upload **P** |
| Visit: Departure | Shared workflow stage scroll | Clamp after stage/content changes | B/P | A | Repeated scroll; departure mutation **P** |
| Visit: Review and completion | Shared workflow stage scroll | Clamp after validation/content changes | B/P | A | Repeated scroll to footer; validation failures **P** |
| Service checklist, application/product forms, report | `JobWorkflow`, keyboard-aware controls | Inherit bounded workflow scroll | B/P | U/P | Existing workflow tests; form keyboard and long list device pass pending |
| Full-size photo viewer | Safe-area view | Viewer now remains within safe bounds | B/P | U/P | Photo tests; image viewer device pass pending |
| Property Profile: Overview, Alerts, Photos, History, Materials | Shared workflow area and tab views | Inherit bounded workflow scroll | B/P | A | Opened all five tabs and repeatedly scrolled; photo viewer/upload pending |
| Reassignment, exception, error and confirmation dialogs | measured `ActionDialog` | Numeric body bounds replace collapsing shrink | B/P | U/P | Dialog layout tests; narrow device and keyboard pass pending |
| Management Overview, Team, Map, Schedule, Estimates | `BoundedScrollView`, retained mode | Shared offset clamp; map behavior unchanged | B/P | N/A/P | Technician test role cannot enter management; authorized device pass pending |
| Management assignment and exception dialogs | measured `ActionDialog` | Numeric scroll body limit | B/P | N/A/P | Component tests; authorized narrow device pass pending |
| Solo Home and native menu | `BoundedScrollView`, native `Modal` | Main screen and menu bounded | B/P | N/A/P | Solo role needed for physical acceptance |
| Solo customer and schedule sheets | bounded modal list/keyboard scroll | Removed nested customer-list scroll and percentage sizing issue | B/P | N/A/P | Solo role needed; long lists and keyboard pending |
| Solo job edit, estimate and template sheets | bounded modal scroll | Removed fixed form height; bounded template list | B/P | N/A/P | Solo role needed; validation and reopen pending |
| Native date/time pickers | Existing native picker or bounded chooser | No confirmed defect; behavior preserved | B/P | N/A/P | Solo form interaction and iOS native picker pending |

## Required physical acceptance still open

1. On a synthetic technician account, exercise Off Duty → On Duty → End shift and reopen the modal, including location consent and sharing behavior. This was not done against the live BLS account to avoid an operational GPS/shift mutation.
2. On iOS and Android, run the inventory with a narrow device, large system text, keyboard open, short/long and empty/loading/updated content. The available Android check covered only a subset of these combinations.
3. Exercise management and solo-role sheets, form validation failures, long checklists, photo capture/viewer, and navigation away/back while unsaved input is present.
4. Have the owner repeat the exact iPhone Work shift reproduction on a newly built binary. The previous internal iOS ad hoc build was blocked because the Apple team has no registered test device; registering the test iPhone is required before that distribution path can complete.

No app-store binary was submitted as part of this correction.

## Automated build evidence

- Mobile `npm test`: 472 passed, 0 failed.
- Expo Doctor: 18/18 checks passed.
- Separate iOS and Android Hermes JavaScript exports: passed.
- Android `assembleRelease --offline`: passed. Local artifact: `routeLogisticsMobile/android/app/build/outputs/apk/release/app-release.apk`.
- `git diff --check`: passed.

These checks establish compilation and tested behavior. The open physical acceptance items above remain necessary before claiming the layout issue resolved across all supported roles and iOS devices.
