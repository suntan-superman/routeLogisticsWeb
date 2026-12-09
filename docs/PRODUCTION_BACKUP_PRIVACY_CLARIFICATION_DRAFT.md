# Draft privacy clarification — recovery copies

**Status:** Internal owner review only. Do not publish until approved.

Route Logistics protects service and account records with restricted recovery copies. Database backups are scheduled daily with seven-day retention, with a weekly backup scheduled for four-week retention. Recent database changes may also be recoverable for up to seven days through point-in-time recovery. A separate media transfer has completed its first verified copy of uploaded job photos, company logos, and generated documents; subsequent daily copies are scheduled. These private copies are accessible only to authorized recovery personnel and are not shown in ordinary application views.

When a live record is deleted or expires, a copy may remain in a restricted backup until that backup expires. This can include short-lived sign-in challenges, invitation or delivery records, and location-history records that are no longer visible in the application. Recovery procedures do not reactivate expired sign-in codes, revoked access, deleted accounts, or already-processed messages. Location-history copies are used only for disaster recovery, not ordinary tracking or reporting. We review storage-copy retention and remove recovery data under our approved retention process.

**Owner decisions before publication:** Confirm whether the precise seven-day/four-week periods should appear publicly; approve the wording for source Storage seven-day soft delete and backup-object version retention; identify the contact and deletion-request handling process; confirm the final policy matches subsequent successful scheduled transfers and Auth export custody. Do not claim that Firestore restores are certified before a managed backup and isolated restore drill pass.
