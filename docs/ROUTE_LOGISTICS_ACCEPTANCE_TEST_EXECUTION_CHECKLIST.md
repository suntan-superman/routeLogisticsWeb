# Route Logistics acceptance execution checklist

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
