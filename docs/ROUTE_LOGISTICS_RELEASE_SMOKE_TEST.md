# Route Logistics release smoke test

Repeat after each production web deployment or installed iOS/Android build. Allow **35–50 minutes** with pre-existing authorized synthetic records. Use the [master procedure](ROUTE_LOGISTICS_SYSTEM_ACCEPTANCE_TEST_PROCEDURE.md) for detailed steps and the [checklist](ROUTE_LOGISTICS_ACCEPTANCE_TEST_EXECUTION_CHECKLIST.md) for separate platform results. This smoke test never charges a payment method, sends to a real customer, or consumes someone else's invitation.

**Record before starting:** date/time (Pacific), operator, web commit and Netlify deploy ID, active affected Function revisions, device model/OS/app build, synthetic tenant and accounts, expected communication mode. If the tested binary differs from the deployed source, write the mismatch and treat dependent cases as blocked.

| Order / ID | Practical action | Pass evidence |
| --- | --- | --- |
| 1 · W01 | Open `/login` as synthetic owner; reload Dashboard; sign out and confirm Back cannot reopen data. | Protected session and logout behavior observed. |
| 2 · S01 | Sign in with unassociated test account and open `/jobs`; then sign in with valid member. | Unassociated identity denied company data, valid member scoped correctly. |
| 3 · W07 | Open **Customers**, search one known synthetic customer and inspect its properties; do not import during routine smoke. | Expected customer/property IDs and lifecycle visible once. |
| 4 · W10 | Open **Jobs → New Job**, choose synthetic customer, service and saved property; inspect Schedule availability. Save one fresh synthetic job only when this release requires a write acceptance. | Correct classification, property, time and assignee; invalid overlap rejected. Record created ID or mark read-only observation. |
| 5 · W13 | Open **Calendar** and **Dispatch Board** for that date; inspect technician name and marker. | Same job/date/technician in both views. |
| 6 · M01 + M03 | On each installed phone sign in as assigned technician; open Home, Schedule, Route and job details. | Both versions/builds recorded; assigned synthetic job visible with correct status. |
| 7 · X01 | Compare the web job with both phone schedules; refresh once. | No missing/duplicate assignment or wrong property. |
| 8 · M07 | On one spare synthetic job, start an authorized shift and record the next permitted visit transition; inspect critical-alert requirement. | Status persisted once and appears on web. Do not advance an historical completed job. |
| 9 · W16 read-only subset | Open **Jobs → Review jobs to invoice** and one existing synthetic invoice; inspect count and balance. | Completed billable work/invoice links and money agree with source. No issue, email or payment action. |

**Stop and escalate** on tenant leakage, unauthorized mutation, lost offline evidence, duplicate completion, wrong balance, hidden critical hazard, or an installed app that cannot carry out an active visit. Record a defect ID and the exact build/record alias. A cosmetic difference can be logged for the full acceptance run. Fill PASS/FAIL/BLOCKED/N/A per platform in the checklist; never convert an unrun step to PASS.
