# Route Logistics pest-control customer demonstration

**Duration:** 15–20 minutes, plus a 5–10 minute read-only preflight. This script demonstrates implemented field-service workflows; it is not a claim of pesticide regulatory compliance. Follow the [formal procedure](ROUTE_LOGISTICS_SYSTEM_ACCEPTANCE_TEST_PROCEDURE.md), [55-case reconciliation](ROUTE_LOGISTICS_SYSTEM_ACCEPTANCE_RECONCILIATION_2026-12-17.md), and [remaining owner checklist](ROUTE_LOGISTICS_REMAINING_OWNER_ACCEPTANCE_CHECKLIST.md). Do not create or modify production records as part of preparing this documentation.

## Existing synthetic fixture and meeting preflight

Use the existing **Bakersfield Pest Control — Demo** tenant (`OI6T23DbGGeGEGS4p849`). Do not reprovision it. It has one owner, one manager and three active technicians, including Elena Park and Marcus Reed. Keep credentials out of notes and slides. BLS and Acme are unrelated and should not be shown as pest-control customer evidence.

The tenant has five fictional residential customers (Maya Ellis, Jordan Vale, Nora Kim, Theo Brooks, Samira Reed) and two fictional commercial customers (Cedar Market LLC and Harbor Storage LLC). Maya has two service properties. Publicly listed routing reference points are **demonstration data**; their occupants have not requested pest service. Do not show private credentials, real customer contact data, photographs or payment details.

The read-only baseline from December 17 is **7 customers, 8 service properties, 3 active technicians, 15 jobs, 8 completed, $835 completed job value, 7 jobs/$760 awaiting invoicing, 3 draft invoices and 0 technicians on duty**. Four completed physical-device appointments provide current evidence: Maya Ellis at Gosford ($75), Harbor Storage LLC ($150), Theo Brooks ($60), and Samira Reed ($125). Their $410 total is included in the $835 completed-job value. The owner verified completed statuses, pricing and mobile-to-web synchronization. Existing scheduled jobs and recurring plans support the remaining screens. These are demonstration-only values, not published prices or real customer results.

Before the meeting, sign in to the owner web account and one technician device, confirm that the accepted versions are serving, and choose one existing scheduled job, one completed report, one property alert and one recurring plan to show. Check that no actual customer communication is queued. The walkthrough is read-only by default. A live shift or job mutation requires a separate, disposable synthetic acceptance scenario and should not be improvised during the prospect meeting.

## The 15–20 minute route

| Time | Presenter action | What to say and show | Acceptance link |
| --- | --- | --- | --- |
| 0:00–2:30 | Open Dashboard and **Customers**; show Maya and her two saved properties. | Explain customer-wide activity versus property-specific service history. State clearly that every record is synthetic. | W06, M04 |
| 2:30–5:00 | Show **Service Plans**, then a scheduled recurring occurrence in Calendar. | Explain cadence, management attention for a closed day, and that a recurring plan is distinct from an individual appointment. Do not create a job live. | W12–W13 |
| 5:00–8:00 | Open **Dispatch Board**, a job marker, fullscreen details and an existing reschedule history; optionally show Daily Routes. | Show technician names, availability, map fitting and explicit confirmation before reassignment. Route sequencing is distinct from technician assignment. | W11, W13–W14 |
| 8:00–11:30 | Open an existing property alert, approved reference photo, service history and job checklist. On the technician phone show the assigned work order and five-stage workflow without changing it. | Explain critical acknowledgment, access guidance, internal notes, evidence capture and how a technician moves through a visit. | W24, M04, M07–M09 |
| 11:30–15:00 | Open one of the four completed jobs and its report/photos/history, then **Review jobs to invoice** and a draft invoice. | Show completed work awaiting billing and the approval gate. The $760/$835 figures are synthetic demonstration values. Do not issue or email an invoice. | W15–W16, X06 |
| 15:00–17:30 | Show Team Locations' current off-duty state and Location History, then Reports/usage. | Explain that location is visible only during a consented shift; an off-duty historical point is not a live technician. Show management visibility without claiming live tracking now. | W05, W17 |
| 17:30–20:00 | Ask discovery questions and, if relevant, show an existing estimate preview. | Discuss the prospect's recurring cadence, access hazards, billing workflow and regulatory record requirements. Approval, customer decision and scheduling are separate actions. | W08–W09; questions below |

## Separate owner acceptance workflows

These are future controlled tests from the [remaining owner checklist](ROUTE_LOGISTICS_REMAINING_OWNER_ACCEPTANCE_CHECKLIST.md), not steps in the read-only customer demonstration. Use fresh disposable synthetic jobs and record results per device.

**Residential:** create Maya’s inspection at Home → assign an eligible technician → display on both mobile platforms → start shift → acknowledge any critical alert → en route → manual arrival → checklist/work notes → capture job evidence → departure → completion → web service history → management attention → invoice draft → management approval → issued PDF preview → test-ledger balance if authorized. Execute every step on a fresh synthetic job. Record W06, W10, M04–M10, X01, X04, X06 and X08.

**Commercial:** create Cedar Market’s inspection at its service property → review access restrictions and required skill/qualification → reassign with confirmation → reschedule with availability check → complete on the second mobile platform → inspect service report/photo associations and property history → prepare an estimate or invoice as appropriate. Record W10–W16, M04–M10, X02, X03, X05 and X06. Where a provider policy or qualification prevents assignment, demonstrate the warning rather than bypassing it.

## Discovery questions for the pest-control operator

1. Which property warnings must interrupt a technician, and which are reference information (pets, gates, occupants, chemicals, restricted areas)?
2. What exact pesticide/product, concentration, quantity, unit, target pest, application method/location, weather and license records are required in your jurisdiction and by your insurer? Obtain the actual regulation before making a compliance claim.
3. Which services recur weekly, monthly, quarterly or seasonally, and how do you handle weather, access-blocked visits and cancellations?
4. Which technician qualifications, territories, equipment and customer time windows must control dispatch?
5. What is the office’s exception process for completed work without an invoice, disputed visits, partial payments and callbacks?
6. Which photos should stay as permanent property references, which belong to job evidence, and which may appear in customer PDFs?
7. Which communication channels and consent records are required for confirmations, reminders and review requests?
8. What data and documents must move to accounting, and who approves production QuickBooks or payment activation?

**Do not present as available without separate validation:** regulatory-compliant chemical application reporting, live Stripe collection/subscription billing, QuickBooks production synchronization, broad SMS delivery, or certified disaster recovery. Service application records and selected pilot controls exist in source, but suitability to the prospect’s legal requirements requires a dedicated review.
