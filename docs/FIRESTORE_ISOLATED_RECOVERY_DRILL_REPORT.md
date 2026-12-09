# Route Logistics isolated Firestore recovery drill

**Project:** `mi-factotum-field-service`  
**Date:** November 24, 2026 (Pacific)  
**Scope:** Named-database restore and read-only verification. No production database, company record, customer record, or financial record was changed. No application or worker was attached to the drill database.

## Backup and isolation

| Item | Verified value |
| --- | --- |
| Backup | `projects/mi-factotum-field-service/locations/nam5/backups/d3dcbe4a-23cb-4c37-a54b-c5ef531df459` |
| Source | `projects/mi-factotum-field-service/databases/(default)`; native Firestore in `nam5` |
| Source UID | `c3b4a26d-de8c-4c92-8fb0-83c774270b30`, matching the current default database UID |
| Snapshot | `2026-11-24T21:11:10.560137Z` |
| Backup status | `READY` |
| Expiration | `2026-12-01T21:11:10.560137Z` |
| Backup size | The managed-backup resource did not report a byte size. Source database data and indexes measured 18,853,453 bytes at preflight; this is a cost proxy, not the backup's measured size. |
| Drill database | `projects/mi-factotum-field-service/databases/rl-recovery-20261124-2202` |
| Drill database UID / location | `8428b300-a6c5-4ace-9e1b-d5a419fbe884` / `nam5`; distinct from `(default)` |
| Restore operation | `projects/mi-factotum-field-service/databases/rl-recovery-20261124-2202/operations/hOj7GaTVG57OSsWmALMohBAqNW1hbgQiChAaGg` |

The named database did not exist before the drill. The production `(default)` database retained delete protection and its own UID. The temporary database had a distinct UID and delete protection enabled during validation. Production Functions and web/mobile clients use the default database; no runtime configuration or deployment pointed them at the drill database. A newly restored named database does not acquire the default database's Firebase client rules; access defaults to deny unless an explicit named-database rules release is made. One unauthenticated browser-key read was denied. An authenticated client-denial attempt was not performed; no application was configured to target the drill database. Server-side IAM was used only for read-only inspection. The temporary database was subsequently deleted under the separate owner authorization recorded below. [Firestore backup and restore behavior](https://docs.cloud.google.com/firestore/native/docs/backups), [rules for named databases](https://firebase.google.com/docs/firestore/security/rules-structure).

## Timing and cost

| Measure | Result |
| --- | --- |
| Restore initiated | `2026-11-24T22:03:09.472529Z` |
| Backup age at initiation | 51 minutes 58.9 seconds; this is the point-in-time exposure if that snapshot had been the chosen incident recovery point. |
| Restore completed | `2026-11-24T22:14:51.743719Z`; operation state `SUCCESSFUL`, 100% reported work. |
| Database restore duration | **11 minutes 42.3 seconds**, measured from the operation's start and end timestamps. |
| Read-only validation duration | Final full validation pass took **10.4 seconds** (`22:22:54.115Z`–`22:23:04.497Z`). Investigation and follow-up checks around it took longer; this is scanner time, not business RTO. |
| Full business recovery time | **Not measured.** It additionally requires Auth custody/reconciliation, selective production replay, Storage object recovery, worker quarantine, authorization and external-provider checks. |

At the measured source-data-and-index size (0.01756 GiB), a full managed-backup restore at the published `nam5` rate of $0.20/GiB is estimated at **$0.004**, before reads and the temporary database's storage. This is an estimate, not invoice telemetry; the selected backup does not expose its size. Temporary storage and index charges stopped accruing at deletion. At this small size, their estimated amount was below $0.01, excluding reads. **Billed-cost verification remains outstanding** until Cloud Billing attributes the drill charge; the approved drill ceiling is $10. [Firestore pricing](https://cloud.google.com/firestore/pricing).

## Snapshot and relationship validation

To avoid treating later legitimate production changes as restore discrepancies, a read-only aggregation captured counts from `(default)` at the backup's exact snapshot time. No document bodies or identifying customer data were written to the report.

| Collection | Snapshot-time source count | Restored count |
| --- | ---: | ---: |
| Companies | 9 | 9 |
| Team memberships | 10 | 10 |
| Customers | 575 | 575 |
| Jobs | 39 | 39 |
| Recurring service plans | 0 | 0 |
| Estimates | 3 | 3 |
| Invoices | 8 | 8 |
| Financial ledger entries | 1 | 1 |
| Financial receipts | 1 | 1 |
| Customer portal links | 3 | 3 |
| Service application logs | 0 | 0 |
| Job-photo metadata | 17 | 17 |
| Estimate-photo metadata | 1 | 1 |
| Estimate-document metadata | 0 | 0 |
| Portal-document metadata | 1 | 1 |
| Management-report metadata | 0 | 0 |

Additional restored-only counts were 3 estimate-version records, 35 mail-outbox records (all already `sent`), and one **test-mode** payment event. The mail and payment records were inspected only as metadata; no worker or provider transaction was invoked.

| Tenant | Members | Customers | Jobs | Estimates / versions | Invoices | Portal links through authorized customers | Logical service-property records |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Acme Pest Control | 6 | 513 | 19 | 3 / 3 | 3 | 1 | 505 (3 explicitly stored, 502 legacy-address projections) |
| Bakersfield Lawncare Service | 2 | 50 | 1 | 0 / 0 | 1 | 2 | 50 (legacy-address projections) |

**Relationship result: pass for the tested data.** Company, customer, job, service-property, estimate/version, photo, portal-document, portal-link, invoice, receipt, ledger, and test payment-event references had zero missing or cross-tenant relationships. All **649** restored IDs across companies, memberships, customers, jobs, estimates, invoices, portal links, ledger entries, and receipts matched current production IDs and tenant references at comparison time (the exact backup-time count is the authoritative completeness comparison). All 9 company owner references match the current default database. Four active staff memberships have current, enabled Firebase Auth UIDs. Both Acme and BLS owner accounts resolve. The snapshot contains no recurring-plan or service-application-log records and no customer with more than one effective service property, so those relationship types could not be exercised here.

**Financial result: pass for version-2 issued invoices.** Two issued invoices total **$150.00**; $50.00 is represented by one append-only ledger entry and its matching receipt allocation, and $100.00 remains outstanding. Both invoice-level equations `total = paid + credit + balance` hold, and all ledger/receipt allocations refer to the correct tenant and invoice. All 8 restored invoices, the ledger entry, and the receipt had equal field values to current production documents at the comparison time, so no later financial change confused this snapshot comparison. Six older test invoices are outside the version-2 ledger invariant and were not rewritten or inferred as paid.

**Auth reconciliation finding:** three older company records outside Acme and BLS reference two unique owner UIDs that are currently absent from Firebase Auth. A read-only comparison confirmed their owner references are identical in current production and the restored snapshot, so this is not a restore-created discrepancy. Two records are **Synthetic Portal Provider A/B** fixtures from November 14; the third is **Route Logistics Review Test (Synthetic)** from November 15. All three still have `isActive=true` in Firestore, but have no team memberships, no owner profile, and no open jobs. The portal fixtures have no active portal links, and none is Acme, BLS, or an operational company. No present staff authorization path was found; the stale active-company flags are a future identity-reconciliation concern, not a current restore failure. No identity record or membership was changed.

## Storage and sensitive-record safety

The private recovery bucket is `gs://rl-prod-recovery-1030013411579`. The daily transfer retains all original seven protected prefixes and now includes `rlPropertyReferences/`. **All 20 distinct media paths referenced by restored records** were checked against source and recovery-bucket metadata: 2 company logos, 15 job-photo paths, 1 estimate-photo path, 1 estimate PDF path, and 1 portal-document path. Every referenced object existed in both buckets, and size, CRC32C, and MD5 matched where provided. The 17 job-photo metadata records resolve to 15 distinct paths because one older non-Acme/BLS test path is referenced by three records; Acme/BLS are unaffected. Prior Phase 1A acceptance also fetched a logo, job photo, and estimate PDF into memory and verified byte length and MD5. No image or document was exported to a public artifact.

The recovery bucket currently has no management-report object or property-reference object, so those categories lack first-object proof. The restored database has no management-report metadata. The `rlPropertyReferences/` first-object recovery check remains pending until an authorized production reference exists; no synthetic production object was created for this drill.

An actual recovery must not blindly reactivate records from an older snapshot. Before any writer or worker resumes, reconcile Firebase Auth and deletion state against memberships and portal links; reject expired OTP challenges and invitations; retain revocations; filter expired GPS data; compare payment event IDs with current ledgers/provider state; quarantine already delivered email, SMS, and push outbox entries; and preserve operation IDs and current idempotency evidence. No such mutations were run in this isolated drill.

Firebase Authentication is outside Firestore backups. No identity export, password hash, or custom-claim export was authorized here. The dedicated Auth bucket is empty, with public access prevention, uniform bucket-level access, and seven-day soft delete. Its direct IAM policy has only project Owner/Editor legacy bindings; the project has one human Owner and three Editor service accounts with inherited access. No customer-managed KMS key is configured, so Google-managed encryption at rest applies; independently verified workstation encryption and restricted export custody remain prerequisites. The media recovery bucket, Git and CI artifacts must never hold Auth exports. See the [runbook](PRODUCTION_RECOVERY_RUNBOOK.md) for the proposed protected export and UID reconciliation procedure.

## Authorized temporary-database cleanup

On November 24 the owner authorized deletion of **only** `projects/mi-factotum-field-service/databases/rl-recovery-20261124-2202`. Immediately before deletion, its name, UID `8428b300-a6c5-4ace-9e1b-d5a419fbe884`, `nam5` location, and deletion protection were verified separately from `(default)`. Recovery evidence was preserved in this report. No application or worker referenced the temporary database. The original managed backup remained `READY`. Deletion protection was disabled only on the named database; the delete request included its current etag to protect against a concurrent configuration change.

**Cleanup result: pass.** A direct describe of the temporary database returned `NOT_FOUND`; the project database list contained only `(default)`. Production `(default)` retained UID `c3b4a26d-de8c-4c92-8fb0-83c774270b30`, deletion protection enabled, and PITR enabled. The daily and weekly managed-backup schedules retained their original IDs and retention periods. Backup `d3dcbe4a-23cb-4c37-a54b-c5ef531df459` remained `READY`. No backup, recovery bucket, or Storage transfer job was deleted. Actual billed cost remains to be checked after billing data is available.

The drill **passes isolated Firestore restore, snapshot-count, tested relationship, financial-ledger, unauthenticated client-denial, and referenced-media checks**. A read-only unauthenticated Firebase client request to the temporary database returned HTTP 403 `PERMISSION_DENIED`; the privileged server verifier could read it. The source default database was never a restore target. The drill does not certify full disaster recovery. Auth custody/export and reconciliation (including older orphaned owner references), real incident replay controls, categories absent from the snapshot, and property-reference first-object proof remain separate acceptance items.
