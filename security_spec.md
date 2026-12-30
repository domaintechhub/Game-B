# Universal King — Firestore Security Specification

## Data Invariants
1. **Private PII Isolation**: `/users/{userId}` stores player `email` and can only be read, created, or updated by `request.auth.uid == userId`. No blanket reads exist.
2. **Public Profile Integrity**: `/publicProfiles/{userId}` contains no PII (no email, phone, address). Anyone signed in can read for leaderboard rendering; only the owning verified user can write their own document.
3. **City Ownership & Visibility**: `/cities/{cityId}` documents can be read by their owner (`resource.data.ownerId == request.auth.uid`) OR when explicitly published (`resource.data.isPublic == true`).
4. **Strict Anti-Shadow & Bounded Arrays**: Every write validates exact required + allowed keys, strictly bounded string sizes, numeric ranges, `isValidId()` on document IDs, and bounded array lengths (`unlockedSectors <= 25`, `researchIds <= 20`, `achievementIds <= 30`, `buildings <= 450`).
5. **Immutable Ownership & Temporal Integrity**: `ownerId` and `createdAt` cannot change after creation; `createdAt == request.time` on create and `updatedAt == request.time` on update.

## Dirty Dozen Adversarial Payloads (All Must Fail with PERMISSION_DENIED)
1. Unauthenticated read of `/users/alice`.
2. Authenticated user `bob` reading `/users/alice` (PII leak attempt).
3. User `alice` creating `/users/alice` with unverified email (`email_verified: false`).
4. User `alice` creating `/cities/c1` with shadow field `isAdmin: true`.
5. User `alice` creating `/cities/c1` with `ownerId: "bob"` (identity spoofing).
6. User `alice` updating `/cities/c1` to change `ownerId` from `"alice"` to `"bob"`.
7. User `alice` creating `/cities/c1` with a 200-char junk document ID (ID poisoning).
8. User `bob` deleting `/cities/alicesCity` owned by `alice`.
9. User `bob` listing `/cities` without filtering to `isPublic == true` or `ownerId == bob`.
10. User `alice` creating `/cities/c1` with `taxRate: 999` or `happiness: 500`.
11. User `alice` updating `/cities/c1` with forged past `updatedAt` timestamp instead of `request.time`.
12. User `alice` creating `/cities/c1` with `buildings` array exceeding 450 items (Denial of Wallet).
