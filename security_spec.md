# Security Specification — MAJAGUAS.NET16 TV

## 1. Data Invariants

1. **Zero-Trust Default Deny**: Every unmapped Firestore path is denied for both read and write.
2. **RBAC Admin Gate**: Only verified ISP administrators (`majaguas55@gmail.com` with `email_verified == true`, or a UID present in `/admins/{uid}` with `email_verified == true`) may create, update, or delete `/channels/{channelId}` and `/subscribers/{subscriberId}`.
3. **PII Isolation**: `/subscribers/{subscriberId}` contains subscriber names, usernames, contract codes, and emails. Non-admin users can NEVER list `/subscribers` unless constrained strictly to `resource.data.authUid == request.auth.uid`, and can NEVER read another subscriber's document.
4. **No Plaintext Credentials**: Passwords are never stored in Firestore documents; authentication credentials are handled exclusively through Firebase Auth.
5. **Strict User Subcollection Scoping**: `/users/{userId}/favorites/{channelId}` and `/users/{userId}/watchHistory/{channelId}` are readable only by `userId == request.auth.uid` (or admin), and writable only by a verified owner whose `incoming().userId == request.auth.uid`.
6. **Channel Catalog Integrity**: Signed-in subscribers may only read channels where `resource.data.isActive == true`. Only admins may see inactive/draft channels or modify channel stream URLs.
7. **Temporal & Structural Integrity**: All `createdAt` / `updatedAt` / `watchedAt` fields must equal `request.time`; `createdAt` and `createdBy` / `userId` are immutable on update. All string fields enforce explicit `.size()` bounds and IDs enforce `^[a-zA-Z0-9_-]+$`.

## 2. The "Dirty Dozen" Adversarial Payloads

1. **Privilege Escalation (Self-Admin Write)**: Regular user tries to create `/admins/{uid}` with `role: "superadmin"`. -> MUST RETURN `PERMISSION_DENIED`.
2. **Email Spoofing Attack**: Unverified account (`email_verified: false`) with email `majaguas55@gmail.com` tries to create a channel. -> MUST RETURN `PERMISSION_DENIED`.
3. **PII Blanket List Scrape**: Authenticated non-admin subscriber attempts unfiltered `list` on `/subscribers`. -> MUST RETURN `PERMISSION_DENIED`.
4. **Cross-Subscriber PII Get**: Authenticated subscriber A tries to `get` `/subscribers/sub_B` owned by subscriber B. -> MUST RETURN `PERMISSION_DENIED`.
5. **Shadow Field Injection on Channel Create**: Admin sends valid channel payload plus extra ghost field `isPremiumBypass: true`. -> MUST RETURN `PERMISSION_DENIED`.
6. **Stream URL Protocol Injection**: Admin attempts to create channel with `streamUrl: "javascript:alert(1)"`. -> MUST RETURN `PERMISSION_DENIED`.
7. **ID Poisoning Attack**: User attempts to write to `/users/{uid}/favorites/` with a 200-char ID containing `$` and spaces. -> MUST RETURN `PERMISSION_DENIED`.
8. **Identity Spoofing on Favorite Create**: Verified user A tries to create `/users/userA/favorites/ch1` with `userId: "userB"`. -> MUST RETURN `PERMISSION_DENIED`.
9. **Timestamp Forgery**: User attempts to write `createdAt: "2020-01-01T00:00:00Z"` instead of `request.time`. -> MUST RETURN `PERMISSION_DENIED`.
10. **Immutable Field Tampering**: Admin attempts to modify `createdAt` or `createdBy` during subscriber update. -> MUST RETURN `PERMISSION_DENIED`.
11. **Inactive Channel Leak**: Non-admin user tries to `get` an inactive channel (`isActive: false`). -> MUST RETURN `PERMISSION_DENIED`.
12. **Value Poisoning / Oversized Payload**: Verified user tries to store a 500-char `channelName` in `/users/{uid}/favorites/ch1`. -> MUST RETURN `PERMISSION_DENIED`.
