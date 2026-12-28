# Security Specification & Payload-First TDD — Islamicity 4B Superapp

## 1. Data Invariants
1. **Identity & Anti-Privilege-Escalation**: A user registering in `/users/{userId}` can only assign themselves the base `jamaah` role unless they are verified as `isAdmin()` (bootstrapped via verified `tamankuliner.islamicity@gmail.com` or `/admins/{uid}`). Users cannot mutate their own `role` field on update.
2. **PII Isolation**: Emails, phone numbers, and street addresses are stored strictly in `/users/{userId}/private/{docId}` and `/jamaah/{memberId}/private/{docId}`, readable only by the document owner or `isAdmin()`.
3. **Blockchain Ledger Integrity**: Every `/transactions/{txId}` document enforces 64-character lowercase hexadecimal `prevHash` and `blockHash`, server `request.time` for `createdAt`, and immutable terminal status `'verified'`.
4. **Path & Size Hardening**: All document IDs (`userId`, `productId`, `txId`, `memberId`, `eventId`, `registrationId`, `backupId`, `planId`, `qrisId`) are validated with `isValidId()`, and every string and list enforces explicit `.size()` bounds.
5. **Event Registration Integrity**: Every `/events/{eventId}/registrations/{registrationId}` requires parent `/events/{eventId}` existence via `exists()`, stores zero contact PII, binds `registeredBy == request.auth.uid`, and pairs non-staff self-registration/cancellation with atomic `getAfter()` state sync on `registeredCount`.
6. **Multi-QRIS Storefront Integrity**: Every `/qrisProfiles/{qrisId}` enforces strict EMVCo payload bounds (`20..512` chars), validated NMID regex, immutable `ownerId` and `createdAt`, and restricts inactive/draft profile visibility to `isStaffOrManager()` or document owner.

## 2. The "Dirty Dozen" Attack Payloads
1. **Self-Admin Escalation**: Creating `/users/attacker` with `role: "super_admin"` by non-admin user -> `PERMISSION_DENIED`.
2. **Role Mutation on Update**: Updating own `/users/uid` to change `role` from `"jamaah"` to `"takmir"` -> `PERMISSION_DENIED`.
3. **Shadow Field Injection**: Creating `/products/p1` or `/qrisProfiles/q1` with an extra ghost key `isVerified: true` -> `PERMISSION_DENIED`.
4. **PII Scraping**: Reading `/users/victim/private/info` as another signed-in user -> `PERMISSION_DENIED`.
5. **Unverified Email Spoofing**: Writing to `/products/p1` or `/qrisProfiles/q1` with `email_verified: false` -> `PERMISSION_DENIED`.
6. **Negative Price / Stock Poisoning**: Creating `/products/p1` with `priceIdr: -5000` or `stock: -10` -> `PERMISSION_DENIED`.
7. **ID Poisoning**: Creating `/products/invalid$$$id_exceeding_bounds` -> `PERMISSION_DENIED`.
8. **Timestamp Spoofing**: Creating `/transactions/tx1` with backdated client `createdAt` (`!= request.time`) -> `PERMISSION_DENIED`.
9. **Terminal Ledger Tampering**: Updating a `'verified'` transaction's `amountIdr` or `blockHash` -> `PERMISSION_DENIED`.
10. **Orphaned Jamaah / Event Subcollection Write**: Creating `/jamaah/nonexistent/private/contact` or `/events/nonexistent/registrations/uid` when parent does not exist -> `PERMISSION_DENIED`.
11. **Array Type Poisoning**: Creating `/products/p1` with `syncChannels: [12345]` (non-string element) -> `PERMISSION_DENIED`.
12. **Blanket List Scraping**: Listing `/jamaah` or `/qrisProfiles` inactive drafts as a basic `jamaah` user for records belonging to someone else -> `PERMISSION_DENIED`.
