# Route Logistics pest-control customer demonstration

**Duration:** 15–20 minutes, plus 30 minutes to prepare and verify authorized synthetic fixtures. This script demonstrates implemented field-service workflows; it is not a claim of pesticide regulatory compliance. Follow the [master acceptance procedure](ROUTE_LOGISTICS_SYSTEM_ACCEPTANCE_TEST_PROCEDURE.md), record results in its [checklist](ROUTE_LOGISTICS_ACCEPTANCE_TEST_EXECUTION_CHECKLIST.md), and run the [release smoke test](ROUTE_LOGISTICS_RELEASE_SMOKE_TEST.md) first. Do not create or modify production records as part of preparing this documentation.

## Fixture to prepare before the meeting

Use a dedicated synthetic pest-control tenant only with owner authorization. BLS can support existing lawn-care regression tests, but its service catalog and records do not represent a pest-control company. Label every fixture **DEMONSTRATION DATA**. The owner should provision, through existing Company Setup and invitation flows, one owner, one manager and three technician members (for example Elena Park, Marcus Reed and Priya Shah). Use verified owner-controlled inboxes; keep credentials out of notes and slides. Make one unrelated-company identity available only for a private security check, not the customer demo.

Prepare five fictional residential customers (Maya Ellis, Jordan Vale, Nora Kim, Theo Brooks, Samira Reed) and two fictional commercial customers (Cedar Market LLC and Harbor Storage LLC). Give Maya two distinct synthetic service properties. Use approved, routable owner-controlled test addresses for any live map or coverage check. Example labels such as “Maya Ellis — Home” and “Maya Ellis — Rental” are fictional; do not use an unvalidated made-up street as evidence that mapping works. Use `.invalid` email domains when delivery is disabled. Do not use real customer phone numbers, photographs or payment details.

Suggested service catalog and **demonstration-only** price inputs: initial pest inspection $75, general treatment $125, follow-up treatment $60, commercial inspection $150, and quarterly maintenance $110. Enter prices manually under existing company rules and verify tax/discount settings before preview; these are not product defaults or published rates. Prepare two or more authorized service templates if desired, one recent synthetic completed residential job with checklist and private photo, one scheduled commercial job, one rescheduled job with history, one reassigned job, one paused recurring plan and one completed billable job with either no invoice or a controlled draft. Have a synthetic issued invoice only if the owner has already authorized its creation. Preload approved property reference photos and a separate job-evidence photo. Keep all customer communications disabled or confined to controlled test inboxes.

For the complete acceptance run, add one recurring maintenance visit where configured, one follow-up treatment, one closed-day occurrence requiring management attention, and separate jobs for iOS and Android offline/completion tests. The demonstration can display prepared records; it should not depend on a scheduled worker executing during the meeting.

## The 15–20 minute route

| Time | Presenter action | What to say and show | Acceptance link |
| --- | --- | --- | --- |
| 0:00–2:00 | Open owner Dashboard and **Customers**. Search Maya, show Home and Rental properties. | “The customer record and each service property stay separate; the visit uses a selected property.” Show the synthetic-data label. | W06, M04 |
| 2:00–4:00 | Open **Company Setup → Services**, then **Jobs → New Job → Job & Property**. Select initial pest inspection, Maya, and one saved property. | “Service, customer and property are chosen once. The form carries the selected address into scheduling.” Avoid saving a new job unless authorized. | W03, W10 |
| 4:00–6:00 | Open **Schedule** in the job form, choose date/time/duration and technician, review availability and **Details & Review**. | Show a valid slot and, if prearranged, an overlap warning. Explain that manager confirmation creates the appointment. | W04, W10 |
| 6:00–8:00 | Open **Calendar** and **Dispatch Board**. Show a prepared reassignment and reschedule history. | “Dispatchers see technician names and can confirm changes after checking availability.” If the six-stop route is prepared, briefly show **Daily Routes** route order and warnings. | W11, W13, W14 |
| 8:00–12:00 | On a signed-in technician phone, open **Home → Schedule → work order → Property Profile**, then the five-stage **Visit Workflow**. | Show property access guidance/alerts, manual arrival, work details, checklist, Photos and evidence, Departure, Review and completion. Use prepared evidence; do not complete an historical job live. | M03–M10, X01 |
| 12:00–15:00 | Back on web, open the prepared completed job: **Jobs → Job Details → Service / Photos / History**, then **Review jobs to invoice**. | “Completed billable work enters management attention; service evidence remains separate from permanent property references.” Show draft invoice and management approval gates without issuing/sending. | W15–W16, X05–X06 |
| 15:00–17:00 | Open **Estimates** and an approved synthetic estimate PDF; optionally show a controlled customer portal provider view. | “Approved versions are locked; customer approval and scheduling are separate decisions.” Do not send a real message. | W08–W09, X07 |
| 17:00–20:00 | Show **Reports** or a precomputed Unbilled Completed Work view, then ask discovery questions. | Explain what is measured and which integrations are test-only or deferred. Invite feedback on the operator workflow. | W17; questions below |

## Two complete workflows for owner acceptance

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
