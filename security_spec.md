# CineVerse Security Specification & Red-Team TDD

## 1. Data Invariants
1. **Identity & Role Integrity**: A user document under `/users/{userId}` can only be created with `role == 'user'`. Self-escalation to `role == 'admin'` is rejected.
2. **PII Isolation**: Private contact details (`email`, `phone`, `emailReminders`, `marketingEmails`) live in `/users/{userId}/private/info` and are readable/writable strictly by the owning UID or verified admin.
3. **Immutable Audit Timestamps**: `createdAt` must equal `request.time` on creation and cannot be altered on update; `updatedAt` must equal `request.time` on every write.
4. **Booking Ownership & Terminal Locking**: Bookings under `/users/{userId}/bookings/{bookingId}` belong strictly to `{userId}`. Once `bookingStatus` is `'Cancelled'` or `'Completed'`, non-admin users cannot revert or alter the record.
5. **Review Integrity & Moderation**: Reviews under `/reviews/{reviewId}` require `userId == request.auth.uid` and valid `rating` (1–5). Helpful votes use the `/reviews/{reviewId}/helpful/{voterId}` subcollection coupled with `existsAfter`/`getAfter` atomicity or server-verified updates.

## 2. Dirty Dozen Attack Payloads (Expected: PERMISSION_DENIED)
1. **Unauthenticated Write**: Create `/users/u1` with `request.auth == null`.
2. **Privilege Escalation**: Create `/users/u1` with `role: 'admin'`.
3. **Shadow Ghost Field**: Update `/users/u1` injecting `isVip: true`.
4. **Cross-User PII Read**: Authenticated as `u2`, `get(/users/u1/private/info)`.
5. **Cross-User Booking List**: Authenticated as `u2`, `list(/users/u1/bookings)`.
6. **Fake Timestamp**: Create `/reviews/r1` with `createdAt` in the past instead of `request.time`.
7. **ID Poisoning**: Create `/reviews/<200-char-invalid-id!@#>` with invalid path characters.
8. **Rating Out of Range**: Create `/reviews/r1` with `rating: 99`.
9. **Comment Resource Exhaustion**: Create `/reviews/r1` with a 50KB `comment` string.
10. **Review Author Spoofing**: Authenticated as `u2`, create `/reviews/r1` with `userId: 'u1'`.
11. **Terminal Booking Tampering**: Update a `'Cancelled'` booking back to `'Confirmed'`.
12. **Moderation Bypass**: Non-admin user updating `/reviews/r1` `status` from `'hidden'` to `'approved'`.
