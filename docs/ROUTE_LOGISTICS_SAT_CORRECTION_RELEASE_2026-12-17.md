# System acceptance correction release 1 — December 17, 2026

## Scope and evidence

This release addresses RL-SAT-001 through RL-SAT-021 against production baseline `adcc94a4d247e01cac685681001dcd91a0f48f25`. The owner confirmed the underlying residential and commercial workflows listed in the acceptance brief on web, iOS, and Android. Those observations are **owner-observed PASS**, not a completed run of the 55-case formal acceptance register. The corrected layouts and new mobile build require targeted owner regression after release.

| Finding | Original observation | Correction and established cause | Area | Status |
| --- | --- | --- | --- | --- |
| RL-SAT-001 | Ready-to-invoice Jobs displayed $0 while detail and invoice used the real price. | The management-attention projection omitted `totalCost`. It now includes the stored value; the shared display resolver separates missing price from legitimate zero. | Functions, Jobs | Implementation complete; automated PASS; owner regression pending |
| RL-SAT-002 | Duration appeared as `1` or `1 hours`. | Shared hours-to-readable-duration formatting; no scheduling value changes. | Jobs, Calendar, Dispatch, mobile work order | Implementation complete; automated PASS |
| RL-SAT-003 | Icon actions lacked clear purpose. | Added action titles and accessible names to affected customer and job controls; existing confirmation behavior remains. | Web record actions | Implementation complete; automated PASS; owner regression pending |
| RL-SAT-004 | Customer address appeared absent despite saved service properties. | Customer-level address explicitly labeled separately from service properties. | Customers | Implementation complete; owner regression pending |
| RL-SAT-005 | Customer Details was one long panel. | Overview, Properties, Communications, and Administration tabs organize existing operations. | Customers | Implementation complete; owner regression pending |
| RL-SAT-006 | Company Setup consumed too much vertical space. | Compacted Company/Team layouts, separated collapsible qualifications, and clarified team count. | Company Setup | Implementation complete; owner regression pending |
| RL-SAT-007 | Calendar showed an internal technician ID. | Calendar now resolves the company roster and uses a name with safe unassigned/unavailable fallbacks. | Calendar | Implementation complete; automated PASS; owner regression pending |
| RL-SAT-008 | Calendar appointments used the same purple color regardless of status. | Event rendering now maps the authoritative status to the existing legend. | Calendar | Implementation complete; automated PASS; owner regression pending |
| RL-SAT-009 | Calendar was too tall and did not center business hours. | Reduced slot/header density and initially positions the view at company opening time while retaining access to other hours. | Calendar | Implementation complete; owner regression pending |
| RL-SAT-010 | Large dispatch cards reduced daily capacity. | Compact job table is the desktop default, with detailed cards optional; compact team list and contextual help retain actions. | Dispatch | Implementation complete; owner regression pending |
| RL-SAT-011 | Dispatch repeated the ZIP code in formatted addresses. | Shared address formatter avoids repeated postal codes. | Dispatch | Implementation complete; automated PASS |
| RL-SAT-012 | Long sidebar email overflowed. | Email truncates within the sidebar and exposes the full value through a tooltip. | Web layout | Implementation complete; owner regression pending |
| RL-SAT-013 | A map marker was clipped despite six mapped jobs. | Fit padding increased and fitting responds to layout/filter changes while retaining deliberate user pan/zoom. | Dispatch map | Implementation complete; automated PASS; owner regression pending |
| RL-SAT-014 | Dispatch Job Details was a long continuous panel. | Persistent header and five tabs separate overview, property, service, photos, and history; existing actions remain. | Dispatch | Implementation complete; owner regression pending |
| RL-SAT-015 | iOS OTP digits were spaced and clipped. | One numeric input drives six visual slots, with paste/autofill and existing verification handling. | Mobile login | Implementation complete; automated PASS; device regression pending |
| RL-SAT-016 | Android login required scrolling to legal links. | Reduced branding and explanatory spacing while retaining authentication and legal controls. | Mobile login | Implementation complete; device regression pending |
| RL-SAT-017 | Retained-work messages appeared twice. | Removed duplicate banners; only compact contextual resume affordances remain. | Mobile workspace | Implementation complete; automated PASS; device regression pending |
| RL-SAT-018 | Off-duty worker had to leave a job to start shift. | The work order opens the existing shift dialog and returns to the job after success. | Mobile work order | Implementation complete; automated PASS; device regression pending |
| RL-SAT-019 | Bottom navigation required Back to Job then Close. | Navigation now opens the selected destination directly and suspends the work order with its stage and drafts intact. | Mobile workspace | Implementation complete; automated PASS; device regression pending |
| RL-SAT-020 | iOS Arrival could scroll to a blank screen. | Bounded scroll recalculates and clamps an offset retained after content or keyboard changes. | Mobile shared scroll | Implementation complete; automated PASS; iOS device regression pending |
| RL-SAT-021 | Customer identity disappeared when scrolling detail. | Persistent customer header, tabs, footer, and selected property context. | Customers | Implementation complete; owner regression pending |

The four high-priority causes were: omitted price in the attention query (001), use of raw assignment ID without roster resolution (007), absence of status-specific event styling (008), and navigation treating a retained job as a blocking overlay (019). No stored job price, appointment, invoice, or historical acceptance record was changed.

## Automated validation

Results are recorded from this release source and do not substitute for physical-device acceptance.

| Check | Result |
| --- | --- |
| Web lint | PASS |
| Web unit and UI suite | 591 passed |
| Mobile unit and UI suite | 474 passed |
| Functions suite | 259 passed, 1 existing skip |
| Production web build | PASS, 1,538 modules |
| Browser smoke | 16 passed in the broad run; two stale browser setup/assertion failures were corrected and each focused rerun passed. All three added RL-SAT browser cases passed, including filtered pricing, customer tabs, and dispatch details. |
| Firestore rules and emulator integration | PASS, 628 tests |
| Android release APK | PASS, version 1.0.4 (7) |
| iOS JavaScript export | PASS, generated Hermes bundle locally; physical iPhone build pending on Mac mini |

## Production and data preservation

The correction source commit is `589c3f04466cecc67cf221d04ef77262ab7fac22`. Netlify production deployment `6b244f9b3f924c9644163e5f` reached `ready` with that source commit. The production site and the immutable deploy URL both served `/assets/index-BJmhmGOl.js`; `/`, `/jobs`, `/customers`, `/dispatch`, `/calendar`, and `/login` each returned HTTP 200. Firebase deployed only `routelogistics:rlReadWorkspace` in `us-central1`, from revision `rlreadworkspace-00021-xif` to `rlreadworkspace-00022-big`; Cloud Run routes 100% to the new revision. No rules, indexes, or other Functions were deployed. The only backend source change is the management-attention job projection. No financial records or existing demonstration jobs were modified by this release.

A read-only production query of Bakersfield Pest Control — Demo on December 17 returned **7 customers, 8 saved service properties, 3 active technician memberships, 15 jobs, 6 completed, 9 other jobs, $650 total completed job value, 5 completed jobs absent from non-void invoices, 3 draft invoices, and 0 on-duty members**. These match the brief's expected counts. The query emitted only aggregate numbers, no customer identities or addresses.

## Targeted owner regression

1. **Web pricing and Calendar:** Open Ready to invoice and the normal Jobs list; compare price to Job Details and invoice preview. Check technician names, duration, and five status colors.
2. **Customers:** Check all four tabs, header, saved property context, SMS disclosure, portal invitation, and close behavior.
3. **Company Setup:** Review compact Company, Services, and Team layouts, ownership controls, and qualification sections at 100% zoom.
4. **Calendar and Dispatch:** Check desktop density at 1366×768 and 1920×1080, table/card toggle, filters, and rescheduling actions.
5. **Dispatch map/details:** Fit all six markers, resize/pan and reload, then review all five detail tabs and critical alerts.
6. **Mobile login:** Enter/paste an OTP, try invalid-code feedback, and verify legal links on a typical Android screen.
7. **Retained work:** Make an unsaved checklist edit, switch tabs, resume, and verify the edit and workflow stage. Repeat with a pending offline operation.
8. **Off-duty:** Open a job while off duty, start the shift from it, and confirm the job remains open and work controls become available.
9. **iOS Arrival:** Scroll all five stages, including after keyboard dismissal, and verify content can always be reached.
10. **Cross-platform:** Reschedule one synthetic job on web and confirm both phones refresh; complete an authorized synthetic visit and confirm web status. Avoid customer communications.

The formal register still requires offline recovery, authorization, other functional cases, and customer demonstration readiness. No App Store or Google Play submission is included.

## Mobile acceptance builds

`app.json` declares **1.0.4 (7)** on both platforms, retaining iOS bundle ID `com.worksidesoftware.routelogisticsapp`. The Windows Android `assembleRelease` completed successfully in 5 minutes 31 seconds. `aapt` verified package `com.workside.routelogistics`, version 1.0.4, version code 7. Its local artifact is `routeLogisticsMobile/android/app/build/outputs/apk/release/app-release.apk` (77,876,117 bytes; SHA-256 `35EE368C537281F77B6D78BB137599BD9C919DAF79E699CF91CAF88FE09A11FB`). This owner-installation APK uses the existing local native signing configuration; it is not a Play Store submission artifact.

On Windows, after the APK finishes:

```powershell
& "$env:LOCALAPPDATA\Android\Sdk\platform-tools\adb.exe" install -r 'C:\Users\sjroy\Source\routeLogistics\routeLogisticsMobile\android\app\build\outputs\apk\release\app-release.apk'
```

On the Mac mini, after the release commit is available and the iPhone is paired with Xcode:

```bash
cd ~/Source/routeLogistics
git checkout main
git pull --ff-only origin main
cd routeLogisticsMobile
npm ci
npx expo run:ios --device
```

Choose the owner's connected iPhone when prompted. Confirm the installed app reports version 1.0.4, build 7. The command builds and installs locally; it does not submit a binary to Apple.
