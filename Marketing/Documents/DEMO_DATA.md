# Bakersfield Lawncare Service demonstration data

The demonstration seeder is pinned to Firebase project `mi-factotum-field-service` and company `lpjGmKzvYsI2PhiL0HUZ` (Bakersfield Lawncare Service). It refuses to run if that company identity or its communication settings differ from the expected values. Its default mode is read-only.

```powershell
node scripts/bls-demo-data.js --dry-run
node scripts/bls-demo-data.js --verify
node scripts/bls-demo-data.js --apply
```

`--apply` is an authorized production mutation. It creates only records with stable `bls_demo_` IDs or idempotent operation IDs. It does not delete records or modify existing Acme/BLS records. Rerunning it fills the next representative Monday–Friday schedule to 42 appointments without duplicating matching stops. Review the dry run and current company settings before applying it again.

The first run created 50 fictional customers, five disabled fictional technician Auth identities and memberships, 150 jobs, six estimate templates, six recurring plans, eight inquiries, 18 estimates, 30 invoices, ten manual cash ledger entries, three job photos, and one estimate photo. The example photo is generated synthetic artwork, not evidence of actual customer service. Demo contacts use reserved `example.invalid` email addresses and no phone numbers. Property labels explicitly say “Demonstration site” and use public-area coordinates. The seeder does not fabricate GPS tracking, external review requests, customer communications, or Stripe transactions.

The financial records are synthetic examples. The invoice and ledger rows are linked to demo customers, and the ten ledger entries exercise full and partial balances through the existing invoice handlers. They must not be treated as commercial revenue or actual cash received.

The production verification command checks document relationships, invoice balances, numbering uniqueness, photo object existence, representative-week density, and absence of demo email/SMS/review invitation records. It does not substitute for owner review of authenticated browser screens before marketing publication. See `SCREENSHOT_MANIFEST.md` for capture selections and privacy checks.
