# Dynamic Medical Service (DMS) — ERP, Inventory & Double-Entry Accounting

Production-ready React + TypeScript + Tailwind CSS + Firebase Cloud Firestore ERP built for **Dynamic Medical Service (DMS)**, টাঙ্গাইল মেডিকেল কলেজ রোড, সাবালিয়া, টাঙ্গাইল (`01712344467`, `01776-655009`, `https://dynamicms.vercel.app/`).

## Key Capabilities
- **Real Firebase Persistence & RBAC**: Connected to Cloud Firestore with hardened `firestore.rules` enforcing role-based access control (`super_admin`, `admin`, `manager`, `accountant`, `sales`, `inventory`, `purchase`, `viewer`), PII isolation, and immutable financial ledgers.
- **Double-Entry Accounting Engine**: Integer paisa BDT arithmetic preventing floating-point rounding errors. Every sale, purchase, collection, payment, expense, income, transfer, and adjustment posts a strictly balanced journal entry (`Total Debit = Total Credit`) inside atomic Firestore transactions with idempotency keys.
- **Inventory & Batch/Expiry Tracking**: Weighted Average Cost (WAC) valuation, batch/lot expiry alerts, serial-tracked medical machinery, stock ledger, and GL-linked stock adjustments.
- **Sales POS & Atomic Money Receipts**: Split payment methods (Cash, Bank, bKash, Nagad, Rocket), atomic sequential receipt numbering (`DMS-2026-000001`), **A4 Invoice** and **80mm Thermal Receipt** print layouts, Bengali & English amount-in-words, QR verification, WhatsApp sharing, PDF download, and reprint duplicate watermarking.
- **Reports & Exports**: Real-time PDF (`jsPDF`), Excel (`.xlsx` via `ExcelJS`), CSV, and full JSON database backup export.
- **Bilingual & Dual Theme**: Instant English/বাংলা language switcher and Light/Dark mode toggle.

## Setup & Deployment
1. **Install dependencies**: `npm install`
2. **Firebase Config**: Already connected via `firebase-applet-config.json`. To enable Email/Password login in addition to Google Sign-In, open **Firebase Console → Authentication → Sign-in method** and enable **Email/Password**.
3. **Deploy Security Rules**: `firebase deploy --only firestore:rules` (rules already deployed via AI Studio).
4. **Local Development**: `npm run dev`
5. **Production Build & Vercel Deploy**: `npm run build` and deploy the `dist/` directory to Vercel.
6. **Backups**: Use **Backup & Restore** inside the app to download live JSON snapshots, and enable scheduled Firestore exports in Google Cloud Console for automated nightly backups.

> **Security Note**: Review `firestore.rules` and test against your organizational permission policies before granting broad staff access. Bootstrapped Super Admin is `dmesbd1@gmail.com` (verified email required).
