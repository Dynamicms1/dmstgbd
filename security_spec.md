# Security Specification — Dynamic Medical Service (DMS) ERP

## 1. Data Invariants
1. **Default Deny & Verified Identity**: All Firestore operations require an authenticated user (`request.auth != null`). Bootstrapped Super Admin (`dmesbd1@gmail.com`) and all privileged writes require `request.auth.token.email_verified == true`.
2. **Double-Entry Balance Invariant**: Every `journalEntries` document created must satisfy `totalDebitPaisa > 0 && totalDebitPaisa == totalCreditPaisa`, and `status == 'posted'`.
3. **Immutability**: Posted `journalEntries`, `stockMovements`, `auditLogs`, and `idempotencyKeys` cannot be deleted. Corrections use reversal entries (`status: 'reversed'` only).
4. **Role Escalation Prevention**: Users cannot assign themselves privileged roles (`super_admin`, `admin`, `manager`, `accountant`) during profile creation or update their own `role` / `active` field.
5. **PII Isolation**: User profile documents containing email/phone are readable only by the owner (`request.auth.uid == userId`) or verified Admin/Super Admin (`isAdmin()`).
6. **Atomic Idempotency**: Financial transactions write a unique `idempotencyKeys/{key}` document inside `runTransaction` so duplicate submissions fail deterministically.
7. **Size & Type Bounds**: Every string field is bounded by `.size() <= N`, every array is bounded by `.size() <= MAX`, and document IDs match `^[a-zA-Z0-9_\-]+$`.
8. **Temporal Integrity**: `createdAt` on create and `updatedAt` on update must equal `request.time`.

## 2. Adversarial "Dirty Dozen" Payloads (All Must Fail with PERMISSION_DENIED)
1. Unauthenticated read of `/products` or `/customers`.
2. Self-registering user setting `role: "super_admin"` when email is not `dmesbd1@gmail.com`.
3. Spoofed admin email `dmesbd1@gmail.com` with `email_verified: false`.
4. Existing `sales` user updating their own `users/{uid}` document to change `role: "super_admin"`.
5. Non-admin user reading another user's PII doc `/users/{otherUid}`.
6. Creating an unbalanced journal entry (`totalDebitPaisa: 10000, totalCreditPaisa: 9000`).
7. Deleting a posted journal entry `/journalEntries/{id}`.
8. Deleting an audit log entry `/auditLogs/{id}`.
9. Updating a `receipts/{id}` document to alter `receiptNumber` or `paidPaisa`.
10. Injecting a 2KB invalid string as a document ID.
11. Injecting an unexpected ghost field (`isVerified: true`) into `/products/{id}`.
12. Overwriting an existing `idempotencyKeys/{key}` document.
