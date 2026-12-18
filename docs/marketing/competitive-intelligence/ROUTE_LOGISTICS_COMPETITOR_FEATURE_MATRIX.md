# Competitor feature matrix

**Checked:** December 17, 2026. **Evidence codes:** Route Logistics `V` = implemented and owner/automated verified for the named workflow; `A` = available, formal acceptance pending; `L` = available with limitation; `P` = planned or test-only; `N` = not available; `?` = not independently verified. Competitors `D` = publicly documented vendor capability; `T` = tier/plan dependent; `C` = vendor claim needing an implementation check; `?` = not publicly established. A `?` never means absent. See the [source ledger](ROUTE_LOGISTICS_COMPETITIVE_INTELLIGENCE_2026-12-18.md) and [acceptance matrix](../../ROUTE_LOGISTICS_SYSTEM_ACCEPTANCE_RECONCILIATION_2026-12-17.md).

| Capability | Route Logistics | GorillaDesk | PestPac | FieldRoutes | Briostack |
| --- | :---: | :---: | :---: | :---: | :---: |
| **Customer management** ||||||
| Customer records | V | D | D | D | D |
| Multiple service properties | V | T | D | D | D |
| Residential accounts | V | D | D | D | D |
| Commercial accounts | V | T | T | D | D |
| Property-specific service history | V | D | D | D | D |
| Property alerts/access guidance | V | ? | ? | ? | ? |
| Property reference photographs | V | ? | ? | ? | ? |
| Customer portal | A | T | D | T | D |
| **Scheduling and dispatch** ||||||
| Calendar | V | D | D | D | D |
| Recurring service plans | A | D | D | D | D |
| Reassignment/rescheduling | V | D | D | D | D |
| Technician availability check | V | D | ? | D | ? |
| Qualification-based assignment | A | ? | ? | ? | ? |
| Dispatch board | V | D | D | D | D |
| Route visualization | V | D | D | D | D |
| Route optimization | V | T | T | D | D |
| Technician location visibility | V | T | T | ? | ? |
| Shift management/consent | V | T | ? | ? | ? |
| **Mobile field operations** ||||||
| iOS / Android apps | V | D | D | D | D |
| Technician work orders | V | D | D | D | D |
| Arrival / visit record | V | D | D | D | D |
| Service checklists | V | D | D | D | D |
| Technician notes | V | D | D | D | D |
| Photograph capture | V | D | D | D | D |
| Offline capture | A | ? | D | ? | C |
| Offline synchronization/conflicts | A | ? | D | ? | C |
| Job completion | V | D | D | D | D |
| Mobile-to-office sync | V | D | D | D | D |
| **Pest-specific operations** ||||||
| Pest-specific service templates | A | D | D | D | D |
| Material/product records | A | D | D | D | D |
| Chemical application records | A | D | D | D | D |
| Property material history | A | ? | ? | ? | ? |
| Technician qualifications/expiry | A | ? | ? | ? | ? |
| Regulatory/state-specific reporting | N | T | D | T | C |
| Customer treatment documentation | A | D | D | D | D |
| **Financial workflows** ||||||
| Estimates/templates | A | D | D | D | D |
| Invoice creation and approval | A | D / ? | D / ? | D / ? | D / ? |
| Live payment collection | N | D | D | D | D |
| Append-only payment ledger | A | ? | ? | ? | ? |
| Recurring billing | A | D | D | D | D |
| QuickBooks production sync | P | T | D | D | D |
| Completed, unbilled work indicator | V | ? | ? | ? | ? |
| **Business management** ||||||
| Role-based access | V | D | D | D | D |
| Multiple technicians | V | D | D | D | D |
| Multiple branches | ? | T | T | T | D |
| Business reporting | A | D | D | D | D |
| Customer communications/reminders | L | D | D | D | D |
| Review invitations | L | T | D | ? | ? |
| Customer CSV import/export | V | D | D | ? | C |
| Integrations/API ecosystem | L | T | D | D | D |
| Guided onboarding/migration support | L | D | T | C | D |
| Support channels | L | D | D | D | D |

**Source interpretation:** GorillaDesk plan and feature rows come from its [pricing grid](https://gorilladesk.com/pricing/) and [comparison](https://gorilladesk.com/pricing/compare/); PestPac from its [pricing](https://www.pestpac.com/pricing) and [mobile page](https://www.pestpac.com/features/pest-control-mobile-app); FieldRoutes from [pricing](https://www.fieldroutes.com/company/pricing) and [pest solution](https://www.fieldroutes.com/solutions/pest-control-software); Briostack from its [product site](https://www.briostack.com/) and [comparison](https://www.briostack.com/comparison/). Every competitor mark is an advertised/documented feature, not a hands-on validation. Route Logistics sources include [gap inventory](../../COMPETITIVE_FUNCTIONALITY_GAP_ASSESSMENT.md), [reconciliation](../../ROUTE_LOGISTICS_SYSTEM_ACCEPTANCE_RECONCILIATION_2026-12-17.md), [job management](../../../routeLogisticsWeb/src/pages/JobManagementPage.jsx), [property API](../../../functions/propertyProfile.js), [invoice lifecycle](../../../functions/invoices.js) and [mobile workflow](../../../routeLogisticsMobile/App.js). `N` for Route Logistics regulatory reporting means **no verified jurisdiction-specific reporting product claim**; existing chemical records do not prove compliance.
