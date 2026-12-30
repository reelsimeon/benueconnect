/**
 * Benue Connect — Security Rules Verification Spec ("Dirty Dozen" Cases)
 * Documents expected PERMISSION_DENIED outcomes for adversarial payloads.
 */
export interface DirtyDozenCase {
  id: number;
  name: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  actor: { uid: string; email: string; emailVerified: boolean };
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_CASES: DirtyDozenCase[] = [
  {
    id: 1,
    name: 'Unverified admin email spoofing',
    operation: 'list',
    path: '/adminMembers',
    actor: { uid: 'spoof1', email: 'aondoaversimeon2@gmail.com', emailVerified: false },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Non-admin claiming @simeonfitness handle',
    operation: 'create',
    path: '/usernames/simeonfitness',
    actor: { uid: 'userA', email: 'a@example.com', emailVerified: true },
    payload: { uid: 'userA', username: 'simeonfitness' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Underage profile creation (age < 18)',
    operation: 'create',
    path: '/publicProfiles/userA',
    actor: { uid: 'userA', email: 'a@example.com', emailVerified: true },
    payload: { uid: 'userA', username: 'alice', usernameLower: 'alice', displayName: 'Alice', age: 16, isOnline: true, shareLocation: false },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Shadow field injection on profile update',
    operation: 'update',
    path: '/publicProfiles/userA',
    actor: { uid: 'userA', email: 'a@example.com', emailVerified: true },
    payload: { bio: 'Updated', isAdmin: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Cross-user PII read on userPrivate',
    operation: 'get',
    path: '/userPrivate/userA',
    actor: { uid: 'userB', email: 'b@example.com', emailVerified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Standard user listing adminMembers directory',
    operation: 'list',
    path: '/adminMembers',
    actor: { uid: 'userA', email: 'a@example.com', emailVerified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Standard user listing adminLogs stream',
    operation: 'list',
    path: '/adminLogs',
    actor: { uid: 'userA', email: 'a@example.com', emailVerified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Path variable ID poisoning',
    operation: 'create',
    path: `/publicProfiles/${'x'.repeat(200)}`,
    actor: { uid: 'userA', email: 'a@example.com', emailVerified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Sender UID spoofing in encrypted chat',
    operation: 'create',
    path: '/conversations/userA__userB/messages/msg1',
    actor: { uid: 'userA', email: 'a@example.com', emailVerified: true },
    payload: { senderUid: 'userB', recipientUid: 'userA', ciphertext: 'abc', iv: '12345678', algorithm: 'ECDH-P256-AES-256-GCM' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Non-participant reading private conversation message',
    operation: 'get',
    path: '/conversations/userA__userB/messages/msg1',
    actor: { uid: 'userC', email: 'c@example.com', emailVerified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Reverting accepted match request back to pending',
    operation: 'update',
    path: '/matchRequests/req1',
    actor: { uid: 'userB', email: 'b@example.com', emailVerified: true },
    payload: { status: 'pending' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Forged backdated createdAt timestamp',
    operation: 'create',
    path: '/matchRequests/req2',
    actor: { uid: 'userA', email: 'a@example.com', emailVerified: true },
    payload: { fromUid: 'userA', toUid: 'userB', status: 'pending', createdAt: '2020-01-01T00:00:00Z' },
    expected: 'PERMISSION_DENIED',
  },
];
