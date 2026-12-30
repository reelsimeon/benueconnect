# Benue Connect — Security Specification & TDD Plan

## 1. Data Invariants
1. **Identity Isolation**: Only authenticated users with verified emails (`request.auth.token.email_verified == true`) may read member directories or write records.
2. **PII Separation**: Emails, FCM tokens, and private encryption keys live solely in `/userPrivate/{uid}`, readable exclusively by `uid == request.auth.uid` or the verified `@simeonfitness` admin (`isAdmin()`).
3. **Reserved Admin RBAC**: The `@simeonfitness` handle and `/adminMembers`, `/adminLogs`, `/admins` read permissions are restricted strictly to the verified admin account (`aondoaversimeon2@gmail.com` with `email_verified == true`) or documents present in `/admins/{uid}`.
4. **Age Integrity**: Public profiles require integer `age` between 18 and 120; usernames match `^[a-zA-Z0-9_]{3,24}$` with no hardcoded ages.
5. **Encrypted Chat Master Gate**: Access to `/conversations/{convId}/messages/{messageId}` requires membership in the parent `/conversations/{convId}` document (`participantA` or `participantB`).
6. **Temporal & Retention Integrity**: `createdAt` / `updatedAt` timestamps must match `request.time`. Messages carry `expiresAt` within 31 days.
7. **Match Terminal Lock**: Once a `matchRequest` transitions from `pending` to `accepted` or `declined`, non-admins cannot revert or overwrite its status.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Unverified Admin Spoof**: `auth = { uid: 'attacker', token: { email: 'aondoaversimeon2@gmail.com', email_verified: false } }` reading `/adminMembers` → MUST DENY.
2. **Reserved Username Hijack**: Standard user creates `/usernames/simeonfitness` → MUST DENY.
3. **Underage Profile Bypass**: Create `/publicProfiles/{uid}` with `age: 16` → MUST DENY.
4. **Shadow Field Injection**: Update `/publicProfiles/{uid}` with `{ bio: 'Hi', isAdmin: true }` → MUST DENY.
5. **Cross-User PII Read**: User B calls `get /userPrivate/userA` → MUST DENY.
6. **Admin Directory Scrape**: Standard user calls `list /adminMembers` → MUST DENY.
7. **Admin Log Scrape**: Standard user calls `list /adminLogs` → MUST DENY.
8. **ID Poisoning**: Write `/publicProfiles/<1500-char-invalid-id>` → MUST DENY.
9. **Sender Spoof on Chat**: User A creates message in thread with `senderUid: 'userB'` → MUST DENY.
10. **Non-Participant Message Read**: User C reads `/conversations/userA__userB/messages/msg1` → MUST DENY.
11. **Terminal Match Revert**: User B updates accepted `matchRequest` back to `status: 'pending'` → MUST DENY.
12. **Client Timestamp Forgery**: Create `/matchRequests/r1` with `createdAt` backdated to `2020-01-01` → MUST DENY.
