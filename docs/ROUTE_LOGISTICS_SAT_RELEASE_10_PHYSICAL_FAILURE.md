# SAT Release 10 physical failure: photo recovery visibility

RL-SAT-058 and RL-SAT-059 remain **open** pending owner physical acceptance.

## Rendering investigation after failed physical acceptance

The Release 10 Android code 13 APK included the replacement strings. The connected Android device now has code 14; its installed APK hash exactly matches the locally built code 14 APK and contains **Photo needs attention** and **Replace photo**. That device is signed in to the separate pest-control demonstration company, so it cannot expose Theo Brooks's device-private photo queue. The iOS build 11 binary is unavailable on this workstation and its embedded JavaScript has not been independently verified.

The original Release 10 control existed in `components/JobPhotos.js`, which `JobWorkflow` exposes only in the **Photos and evidence** stage, not the photographed **Review and completion** stage. It rendered only for queue rows with `state` exactly `failed` or `conflict`. A historical missing-photo row can carry the missing-file error while still `pending`; that row showed an error but no replacement. The buttons were also inside a 47%-width thumbnail column. `readOnly` (including Off Duty) hid them. Pending completion did not directly hide them. An active critical alert correctly prevents evidence changes until acknowledged.

The exact state of Theo Brooks's queue row is device-private and cannot be read from the production server. The pending-row rendering defect is confirmed by a screen fixture; it remains a candidate explanation, not a confirmed diagnosis of Theo's installed device.

## Targeted correction

- Recognize missing or unreadable photo errors across historical queue formats, even when the row remains pending. Future missing-file errors settle to `failed` instead of being treated as network retries.
- Show a full-width **Photo needs attention** panel above thumbnails on Photos and evidence. It has **Retry upload**, **Replace photo** (gallery), **Replace with camera**, and **Remove optional photo**. The latter still requires confirmation and existing evidence checks. An unavailable thumbnail is labeled **Photo unavailable**.
- Keep the panel and its controls visible but disabled when work is read-only or a critical alert blocks evidence changes, with an explanation of the required action. Existing authorization, critical-alert, required-evidence, and server-acceptance guards remain in force.
- Count historical missing-photo rows in the Review and completion recovery link. The saved completion continues to wait for the replacement upload, using its existing operation ID and preserved work data.
- A subsequent local correction checks whether a pending queued photo's current file exists even before the worker records an error, and provides a **Review photos and evidence** action from a pending completion regardless of the photo's current queue classification. This has passed local tests but has not yet been demonstrated on Theo's physical device.

## Rendered screen evidence

The following are **component-tree fixture projections**, at standard and narrow phone widths. They are generated from the actual rendered React Native `JobPhotos` component with a historical missing photo and pending completion. They demonstrate control presence and layout; they are not screenshots from a native emulator or the owner's device.

- [390 px rendered fixture](test-evidence/release10-photo-recovery-390.png)
- [320 px rendered fixture](test-evidence/release10-photo-recovery-320.png)

## Automated evidence

- Screen-level fixture confirms the recovery panel and enabled **Replace photo**, **Retry upload**, and **Remove optional photo** for a pending historical missing-photo row with a saved completion.
- Integrated screen and real offline queue test: capture offline → save completion offline → remove source photo → reconnect → observe failed photo → press **Replace photo** on the rendered Photos component → upload replacement → original completion reaches the server once. The work summary, labor hours, and completion notes remain intact; only one remote photo and one server completion exist.
- Existing tests cover camera/gallery cancellation, optional-photo removal confirmation, required/report-referenced evidence protection, prior server acceptance, tenant/photographer authorization, retry, and independent synchronization of unrelated jobs.
- Mobile suite: 504 passed, 0 failed. iOS and Android Expo/Hermes exports passed.
- Local Android `assembleRelease` passed. APK: `routeLogisticsMobile/android/app/build/outputs/apk/release/app-release.apk`, 77,899,289 bytes, SHA-256 `F383F72659F0BB2005A2087803AB5C42F0C63B5E48F4E5C2AA31DCE05AAB2969`. `aapt` confirms 1.0.4 code 14. The APK's embedded `assets/index.android.bundle` contains the new **Photo needs attention**, **Replace photo**, and **Retry upload** strings.

Native Android/iOS screenshots of Theo's recovery state and the exact Theo queue state remain unverified. An Android emulator image is not installed on the development workstation. The fixture projections must not be mistaken for native layout validation. RL-SAT-058 and RL-SAT-059 remain open.

## Targeted physical check

Install the next build over the existing application without clearing data. Open Theo Brooks → Photos and evidence. Confirm the full-width recovery panel and **Replace photo**. Replace from gallery or camera, return to Review and completion, review the saved completion, and allow synchronization. Confirm the web job is Completed with one replacement photo and intact work details. Repeat navigation, cancellation, and the visible recovery controls on the other platform. Do not close RL-SAT-058/059 until this passes.

Next local build identifiers: iOS 1.0.4 build 12; Android 1.0.4 version code 14. No store submission or backend deployment is included.

Android install, when ready for physical acceptance: `adb install -r routeLogisticsMobile/android/app/build/outputs/apk/release/app-release.apk` from the repository root. On the Mac mini: `git pull origin main`, `cd routeLogisticsMobile`, `npm ci`, `npm run ios:prepare`, then open `ios/*.xcworkspace` in Xcode and build to the connected iPhone. Install over the existing app; do not uninstall or clear application data.
