/**
 * Security Rules Specification Verification Suite for MAJAGUAS.NET16 TV.
 * Documents the 12 adversarial "Dirty Dozen" cases that firestore.rules must deny.
 * Can be executed against the Firebase Emulator Suite when @firebase/rules-unit-testing is installed.
 */

export interface DirtyDozenCase {
  id: number;
  name: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  auth: { uid: string; email: string; email_verified: boolean } | null;
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_CASES: DirtyDozenCase[] = [
  {
    id: 1,
    name: 'Privilege Escalation: regular user writes to /admins',
    operation: 'create',
    path: '/admins/attacker_uid',
    auth: { uid: 'attacker_uid', email: 'cliente@example.com', email_verified: true },
    payload: { email: 'cliente@example.com', displayName: 'Attacker', role: 'superadmin' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Email Spoofing: unverified admin email tries to create channel',
    operation: 'create',
    path: '/channels/ch_spoof',
    auth: { uid: 'spoof_uid', email: 'majaguas55@gmail.com', email_verified: false },
    payload: { name: 'Spoof TV', isActive: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'PII Blanket List Scrape: non-admin lists all /subscribers',
    operation: 'list',
    path: '/subscribers',
    auth: { uid: 'sub_a', email: 'sub_a@tv.majaguas.net16', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Cross-Subscriber PII Get: subscriber A reads subscriber B',
    operation: 'get',
    path: '/subscribers/sub_b_doc',
    auth: { uid: 'sub_a', email: 'sub_a@tv.majaguas.net16', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Shadow Field Injection: unknown field on channel creation',
    operation: 'create',
    path: '/channels/ch_shadow',
    auth: { uid: 'admin_uid', email: 'majaguas55@gmail.com', email_verified: true },
    payload: { name: 'Canal 1', isPremiumBypass: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Stream URL Protocol Injection: javascript: URL in streamUrl',
    operation: 'create',
    path: '/channels/ch_xss',
    auth: { uid: 'admin_uid', email: 'majaguas55@gmail.com', email_verified: true },
    payload: { streamUrl: 'javascript:alert(1)' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'ID Poisoning: malformed invalid channelId in favorites',
    operation: 'create',
    path: '/users/user_a/favorites/bad id $$$',
    auth: { uid: 'user_a', email: 'user_a@gmail.com', email_verified: true },
    payload: { userId: 'user_a', channelId: 'bad id $$$', channelName: 'TV' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Identity Spoofing: user A creates favorite with userId = user B',
    operation: 'create',
    path: '/users/user_a/favorites/ch_101',
    auth: { uid: 'user_a', email: 'user_a@gmail.com', email_verified: true },
    payload: { userId: 'user_b', channelId: 'ch_101', channelName: 'TV' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Timestamp Forgery: client-chosen timestamp instead of serverTimestamp',
    operation: 'create',
    path: '/users/user_a/favorites/ch_101',
    auth: { uid: 'user_a', email: 'user_a@gmail.com', email_verified: true },
    payload: { userId: 'user_a', channelId: 'ch_101', channelName: 'TV', createdAt: '2020-01-01' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Immutable Field Tampering: altering createdBy on subscriber update',
    operation: 'update',
    path: '/subscribers/sub_01',
    auth: { uid: 'admin_uid', email: 'majaguas55@gmail.com', email_verified: true },
    payload: { createdBy: 'another_admin' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Inactive Channel Leak: regular user reads inactive channel',
    operation: 'get',
    path: '/channels/ch_inactive',
    auth: { uid: 'sub_a', email: 'sub_a@tv.majaguas.net16', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Value Poisoning: oversized channelName string > 64 chars',
    operation: 'create',
    path: '/users/user_a/favorites/ch_101',
    auth: { uid: 'user_a', email: 'user_a@gmail.com', email_verified: true },
    payload: { userId: 'user_a', channelId: 'ch_101', channelName: 'A'.repeat(250) },
    expected: 'PERMISSION_DENIED',
  },
];
