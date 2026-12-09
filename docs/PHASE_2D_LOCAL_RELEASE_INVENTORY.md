# Phase 2D — Scheduling integrity (local implementation)

**Status:** Validated locally on `main`; held from commit, push, deployment, and native builds during Apple App Review.

## Root cause

Company onboarding stores weekday business hours, but recurring generation used technician availability and existing reservations without checking those company hours. A recurring occurrence could therefore be created and assigned on a company closed day. Billing-specific `holidays` are not service scheduling closures and remain separate.

## Behavior

- Company Owners/Admins can record exceptional closed dates in **Company → Review Company Setup → Hours & service areas**. The existing weekday and open/close hours remain authoritative. Closed dates are bounded, validated, deduplicated, and saved by the existing owner-only setup API.
- New or changed manual appointments, assignments, and reschedules are checked against company weekdays, exceptional closed dates, and daily open/close hours. Existing unchanged or completed appointments remain intact. Technician availability, qualifications, and reservation conflicts retain their existing checks.
- Recurring generation retains the original company-local date and deterministic `rl_plan_<planId>_<occurrenceDate>` job ID when that slot is closed. It creates one unassigned, reviewable occurrence with `rescheduleRequired` and an explicit closure reason. Retrying generation cannot duplicate it; the next recurrence follows the original cadence.
- Jobs and Dispatch show the closure reason and a possible next company-open date to Owners/Managers. The suggestion checks only company hours. Management must separately confirm the customer, technician, property, and any other constraints before changing an appointment.
- Moving a held occurrence to an open date or time clears its closure flag after server validation. The original occurrence ID and service-plan date remain unchanged.

## Existing constraint coverage

| Constraint | Manual / reassign / reschedule | Recurring generation |
| --- | --- | --- |
| Company weekday and open/close hours | Checked for new or changed scheduled work | Closed slot becomes unassigned scheduling attention |
| Exceptional closed dates | Checked | Closed slot becomes unassigned scheduling attention |
| Company-local time zone | Date and time stored as company-local schedule; availability uses configured zone | Original recurrence calendar date preserved through DST |
| Technician availability and reservation conflicts | Checked by existing scheduling service | Existing preferred-technician and fallback policy retained |
| Technician qualifications | Phase 2C server check retained | Phase 2C server check retained |
| Customer appointment windows | Existing window fields retained; no new availability promise | Existing window fields retained; no automatic reschedule |
| Recurrence identifiers | Existing plan reservation keys retained | Deterministic occurrence ID and idempotent retry retained |

## Validation

- Functions: 250 passed, 1 pre-existing skip; focused company/scheduling/projection suite: 23 passed.
- Web unit/UI: 550 passed; focused dispatch UI: 9 passed.
- Mobile: 449 passed.
- Firestore emulator: focused recurring/scheduling rerun 32 passed; onboarding, booking, and qualifications also passed in the earlier combined run. That run exposed a malformed legacy-time regression, which was corrected and rerun in the focused suite.
- Browser: onboarding flow including exceptional closed-date save, 2 passed.
- Web production build: passed. No deployed assets changed.

## Limits and release notes

- A suggested company-open date is not a confirmed booking. It does not inspect customer consent, technician travel time, or all property restrictions.
- Customer appointment-window and property-restriction fields are retained, but this correction does not add a new universal constraint engine for them.
- Exceptional dates must be entered by management; there is no external holiday calendar feed.
- Existing appointments are not retroactively moved or invalidated when hours change.
- Broad automated customer SMS is disabled. Before enabling it later, appointment-confirmation and pre-visit producers should explicitly exclude held `rescheduleRequired` occurrences, because they still retain `status: scheduled` for the existing management queue. No messaging code or customer communications were changed in this phase.
- The production hold remains in effect; no production data, customer communication, or Apple reviewer appointments were changed.
- Keep this Phase 2D inventory separate from the Phase 2A, 2B, 2C, and homepage changes already present in the working tree.
