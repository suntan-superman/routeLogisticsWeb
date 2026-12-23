# Route Logistics acceptance execution checklist

## December 22 Release 10 recovery finding

Physical iOS testing found that a failed Theo Brooks photograph and an earlier saved completion could not be resolved from the visit screen. RL-SAT-058 and RL-SAT-059 remain open. Release 10 adds in-visit photo retry/replacement/confirmed optional removal, saved completion review and update, and safe return with saved work. Install the new build over the existing app and follow [Release 10](ROUTE_LOGISTICS_SAT_CORRECTION_RELEASE_10.md); do not clear local data. Formal acceptance totals are unchanged until physical verification.

## December 22 Release 9 physical regression finding

Release 8 restored offline shift state on both platforms. Android passed the owner's offline restart and synchronization check; iOS restored duty and work but the existing Theo Brooks photo could not be read during upload, leaving completion pending and web Scheduled. RL-SAT-058 is open pending physical confirmation with iOS 1.0.4 (10) and Android 1.0.4 (12). Preserve the original queued photo and the unrelated Priya Shah assignment-conflict evidence. See [Release 9](ROUTE_LOGISTICS_SAT_CORRECTION_RELEASE_9.md).

## December 22 Release 8 physical regression finding

The owner installed iOS 1.0.4 (8) and Android 1.0.4 (10). Both restored the authenticated workspace, cached assignments and saved work after an offline process restart, but displayed **Check Status** and prevented further work entry. RL-SAT-057 remains open. Release 8 restores the previously verified active shift from its scoped local record under the existing authorization limit; iOS 1.0.4 (9) and Android 1.0.4 (11) require physical acceptance before this finding can close.

## December 22 Release 7 formal owner session

RL-SAT-045, 047, 048 and 053 passed the owner-observed portions described in [Release 7](ROUTE_LOGISTICS_SAT_CORRECTION_RELEASE_7.md). Automatic invoice refresh and Quick Start persistence retain only automated evidence where not separately observed. Technician web sign-in, protected-route denial, sign-out/Back denial and assigned-work scoping passed as observed UI checks; backend cross-tenant tests remain separate. Manager dashboard and invoice access passed; service-area edit authorization remains undecided. Scheduling overlap detection, alternatives, valid appointment, date-only reschedule, technician-only reassignment, Calendar and mobile updates passed. Owner saw two manager-authored audit entries, while the manager History tab was empty (RL-SAT-056). Android physical offline restart and recovery passed all eight checklist steps. iOS offline capture and reconnection passed, but previously assigned work was inaccessible after an offline restart (RL-SAT-057). In a separate iOS conflict run, stale work was denied with HTTP 403 and retained locally; the owner has not verified retained note-text recovery. Record installed build numbers from each device when retesting; source config is not device evidence. No new full-case PASS is assigned from these partial observations.

| Finding | Owner result | Remaining check |
| --- | --- | --- |
| RL-SAT-054 | New-job default selected a past 9:00 AM | Confirm next company-local eligible future time in deployed web |
| RL-SAT-055 | Conflict blocked save but left enabled submit and trapped form navigation | Confirm disabled submit, all three tabs and retained values |
| RL-SAT-056 | Owner sees two manager-authored revisions; manager sees empty history | Confirm same two entries in manager and owner views, with no technician history access |
| RL-SAT-057 | Release 7 builds on both phones restored assigned work but lost the active shift indicator and blocked editing after offline restart | Install Release 8 builds; verify On Duty · Offline, continued note/checklist/photo/visit entry, reconnection and one accepted copy on both phones |

## December 22 Release 6 initial evidence and targeted retest (historical)

Owner PASS: RL-SAT-033 pricing headings, RL-SAT-050 saved past-appointment acknowledgment, RL-SAT-051 readable history presentation, and RL-SAT-052 displayed estimate acceptance evidence. RL-SAT-045, 047, and 048 are PARTIAL; RL-SAT-053 is a new presentation check. The owner confirmed the override invoice email was received and the permanent customer email remained displayed. Read-only server inspection subsequently confirmed the saved customer email, original cash receipt methods, and Jordan Vale's existing work notes, two visit records, and completed service report after the last reassignment; no job photograph is claimed. No production financial or job record was changed by Release 6 verification.

After Release 6 deployment, check only: (1) Quick Start single-row edit, keyboard controls and persistence after reload; (2) one cash payment and reversal label without a balance change; (3) an already authorized **synthetic** invoice delivery attempt, observing the open dialog change from queued to provider accepted, disabled Send while active, manual Refresh feedback, and the saved email remaining separate; (4) estimate labor and material trash controls at desktop and narrow widths. Do not resend an invoice merely to exercise this checklist. The [remaining owner checklist](ROUTE_LOGISTICS_REMAINING_OWNER_ACCEPTANCE_CHECKLIST.md) carries the separate formal SAT gaps.

## December 21 Release 5 owner evidence

The owner confirmed the principal Release 4 objectives for RL-SAT-035–039, 041–044, 046, 049–050 and dark-theme property alerts. RL-SAT-033 (pricing headings), 045 (Quick Start editing), 047 (ledger names/methods), 048 (email dialog state), and 051 (history wording) passed their main flows but have the narrow Release 5 refinements tracked in [Release 5](ROUTE_LOGISTICS_SAT_CORRECTION_RELEASE_5.md). RL-SAT-052 is a new customer acceptance-evidence refinement. These confirmations do not close every criterion in the formal 55-case register.

Still awaiting focused owner evidence: the permanent customer email remains unchanged after a delivery override; a saved past-time appointment change retains its acknowledgment; and the earlier in-progress reassignment preserves all work evidence. The owner need not repeat the already accepted end-to-end estimate and invoice flows for these checks.

## December 21 SAT findings register

The 17 Release 4 findings (RL-SAT-033, 035–039, 041–051) and the property-alert dark-theme correction are tracked individually in [Correction Release 4](ROUTE_LOGISTICS_SAT_CORRECTION_RELEASE_4_2026-12-21.md#findings-register). Their implementation disposition is **Corrected — awaiting owner verification**. Previously accepted owner evidence remains PASS for the scenarios listed there; a source fix or automated pass does not assign owner PASS to the new correction. Invoice-delivery inbox receipt and the corrected estimate-to-job path require controlled owner checks. The formal 55-case register below remains partial where its other criteria have not been exercised.

## December 17 formal-case reconciliation

The owner confirmed all eight Correction Release 2 web checks and the accepted iOS/Android 1.0.4 (7) scenarios. The [55-case reconciliation](ROUTE_LOGISTICS_SYSTEM_ACCEPTANCE_RECONCILIATION_2026-12-17.md) records each case's criteria, owner and automated evidence, remaining steps, and current status. The [short remaining-owner checklist](ROUTE_LOGISTICS_REMAINING_OWNER_ACCEPTANCE_CHECKLIST.md) groups only unverified steps. This interim status does not fill platform-specific formal result cells below; enter those results with the actual device/build and sanitized evidence when each remaining criterion is run.

| Interim status | IDs | Count |
| --- | --- | ---: |
| PASS — owner verified | M04, M06, M07, X04, X06 | 5 |
| PASS — automated verification sufficient for stated criterion | W22, S03, S04, S05 | 4 |
| PENDING — no owner case execution | W07, W12, W20, M02, M14, X07, X08 | 7 |
| PARTIAL — accepted steps retained; named criteria remain | W01–W06, W08–W11, W13–W19, W21, W23–W24; M01, M03, M05, M08–M13, M15; X01–X03, X05, X09–X10; S01–S02, S06 | 39 |
| BLOCKED / NOT APPLICABLE | None currently justified | 0 |

**Release baseline:** source `fb3e4af` is live on Netlify `6b2468785d1ef604e770d798`; `rlReadWorkspace` is `rlreadworkspace-00023-seq`; both accepted mobile builds are 1.0.4 (7). Documentation-only commit `ea009bf` did not replace the ready application deployment.

## December 17 correction release 2 acceptance evidence

The owner accepted mobile version **1.0.4 (7)** on iOS and Android for RL-SAT-015 through RL-SAT-020 and completed two additional service appointments on those devices. The production web application showed both completed appointments and their correct customer prices. The eight web follow-ups are tracked in [Correction release 2](ROUTE_LOGISTICS_SAT_CORRECTION_RELEASE_2_2026-12-17.md). These observations cover the exercised scenarios and should be reused during formal signoff; they do not mark an entire case complete where other required steps remain. The case register below remains open for reconciliation.

## December 17 owner session observations

The owner confirmed residential and commercial workflows across production web, iOS, and Android, including OTP sign-in; customer and multiple-property reads; calendar and dispatch navigation; assignment and rescheduling; web-to-mobile synchronization; off-duty restrictions and shift start/end; technician GPS reporting; checklists, notes, camera and gallery photographs; job completion and mobile-to-web synchronization; invoice preview and draft creation. These are **owner-observed PASS for the exercised scenarios only**. They do not constitute execution of every step or platform in the formal case register below. The 21 presentation and usability findings and targeted regression steps are tracked in [System acceptance correction release 1](ROUTE_LOGISTICS_SAT_CORRECTION_RELEASE_2026-12-17.md). Preserve the blank case cells until each formal case is run and evidenced.

Use with the [master procedure](ROUTE_LOGISTICS_SYSTEM_ACCEPTANCE_TEST_PROCEDURE.md). Enter `PASS`, `FAIL`, `BLOCKED`, or `NOT APPLICABLE` in each applicable platform column. `—` means that platform is not part of that case. Put a brief observed result and sanitized evidence reference in the last column; do not record credentials, private images or full GPS traces. For a failed or blocked case, enter a defect ID or blocker. Do not infer a mobile PASS from web or automated results.

**Run:** date/time (Pacific) ___ · owner/operator ___ · production web commit/deploy ___ · Firebase revision set ___ · iOS version/build/OS/device ___ · Android version/code/OS/device ___ · synthetic tenant ID/alias ___ · test data set ___ · communication mode ___ · Stripe mode ___

## Phase A — release smoke (35–50 minutes)

Run the [smoke procedure](ROUTE_LOGISTICS_RELEASE_SMOKE_TEST.md). Record its result here, then continue Phase B only if Critical failures are resolved.

| Check | Web | iOS | Android | Observed result / evidence / defect |
| --- | --- | --- | --- | --- |
| W01 sign-in and session | ___ | — | — | ___ |
| W07 customer data read/import boundary | ___ | — | — | ___ |
| W10 new job scheduling | ___ | — | — | ___ |
| W13 Calendar/Dispatch | ___ | — | — | ___ |
| M01 mobile sign-in | — | ___ | ___ | ___ |
| M03 Home/Schedule/Route | — | ___ | ___ | ___ |
| M07 visit transition | — | ___ | ___ | ___ |
| X01 web appointment to both phones | ___ | ___ | ___ | ___ |
| S01 membership denial | ___ | ___ | ___ | ___ |

## Full case register

The columns are separate execution results, not a combined status. If a case applies to multiple platforms, every applicable column needs a result. Priority and detailed steps are in the master procedure.

| ID | Priority | Web | iOS | Android | Actual result / evidence | Defect or blocker |
| --- | --- | --- | --- | --- | --- | --- |
| W01 | Critical | ___ | — | — | ___ | ___ |
| W02 | Critical | ___ | — | — | ___ | ___ |
| W03 | High | ___ | — | — | ___ | ___ |
| W04 | High | ___ | — | — | ___ | ___ |
| W05 | High | ___ | — | — | ___ | ___ |
| W06 | Critical | ___ | — | — | ___ | ___ |
| W07 | High | ___ | — | — | ___ | ___ |
| W08 | Critical | ___ | — | — | ___ | ___ |
| W09 | Critical | ___ | — | — | ___ | ___ |
| W10 | Critical | ___ | — | — | ___ | ___ |
| W11 | Critical | ___ | — | — | ___ | ___ |
| W12 | High | ___ | — | — | ___ | ___ |
| W13 | Critical | ___ | — | — | ___ | ___ |
| W14 | High | ___ | — | — | ___ | ___ |
| W15 | Critical | ___ | — | — | ___ | ___ |
| W16 | Critical | ___ | — | — | ___ | ___ |
| W17 | High | ___ | — | — | ___ | ___ |
| W18 | High | ___ | — | — | ___ | ___ |
| W19 | High | ___ | — | — | ___ | ___ |
| W20 | High | ___ | — | — | ___ | ___ |
| W21 | High | ___ | — | — | ___ | ___ |
| W22 | High | ___ | — | — | ___ | ___ |
| W23 | Critical | ___ | — | — | ___ | ___ |
| W24 | Critical | ___ | — | — | ___ | ___ |
| M01 | Critical | — | ___ | ___ | ___ | ___ |
| M02 | High | — | ___ | ___ | ___ | ___ |
| M03 | High | — | ___ | ___ | ___ | ___ |
| M04 | Critical | — | ___ | ___ | ___ | ___ |
| M05 | Critical | — | ___ | ___ | ___ | ___ |
| M06 | Critical | — | ___ | ___ | ___ | ___ |
| M07 | Critical | — | ___ | ___ | ___ | ___ |
| M08 | Critical | — | ___ | ___ | ___ | ___ |
| M09 | Critical | — | ___ | ___ | ___ | ___ |
| M10 | Critical | — | ___ | ___ | ___ | ___ |
| M11 | Critical | — | ___ | ___ | ___ | ___ |
| M12 | Critical | — | ___ | ___ | ___ | ___ |
| M13 | High | — | ___ | ___ | ___ | ___ |
| M14 | Medium | — | ___ | ___ | ___ | ___ |
| M15 | High | — | ___ | ___ | ___ | ___ |
| X01 | Critical | ___ | ___ | ___ | ___ | ___ |
| X02 | Critical | ___ | ___ | ___ | ___ | ___ |
| X03 | Critical | ___ | ___ | ___ | ___ | ___ |
| X04 | Critical | ___ | ___ | ___ | ___ | ___ |
| X05 | High | ___ | ___ | ___ | ___ | ___ |
| X06 | Critical | ___ | ___ | ___ | ___ | ___ |
| X07 | Critical | ___ | — | — | ___ | ___ |
| X08 | Critical | ___ | — | — | ___ | ___ |
| X09 | Critical | ___ | ___ | ___ | ___ | ___ |
| X10 | Critical | ___ | ___ | ___ | ___ | ___ |
| S01 | Critical | ___ | ___ | ___ | ___ | ___ |
| S02 | Critical | ___ | ___ | ___ | ___ | ___ |
| S03 | Critical | ___ | ___ | ___ | ___ | ___ |
| S04 | Critical | ___ | — | — | ___ | ___ |
| S05 | Critical | ___ | — | — | ___ | ___ |
| S06 | High | ___ | ___ | ___ | ___ | ___ |

**Register totals:** 55 unique cases: 36 Critical, 18 High, 1 Medium, 0 Low. Applicable platform assignments: web 40, iOS 27, Android 27. These are case counts, not claims of execution or pass. X07/X08 use the customer web portal, including a phone browser if desired, and do not count as native mobile cases.

## Decision record

Critical failed ___ · High failed ___ · Blocked ___ · N/A with documented reason ___ · Open defect IDs ___

Residential end-to-end evidence ___ · commercial end-to-end evidence ___ · offline reconciliation ___ · tenant isolation ___ · customer document review ___

**Owner decision:** Pilot approved / approved with listed minor defects / blocked ___ · decision date ___ · owner name ___ · accepted limitations/workarounds ___ · support contact ___ · next retest date ___

For every accepted defect record its scope, workaround, owner and due date. A `BLOCKED` case remains unverified. See the master procedure's release, pilot and store gates before signing.
