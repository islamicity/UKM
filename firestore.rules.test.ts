/**
 * Security Rules Verification Suite (Phase 0 TDD)
 * Verifies the 12 Dirty Dozen payloads against firestore.rules invariants.
 */

export interface DirtyDozenCase {
  id: number;
  name: string;
  collection: string;
  operation: 'create' | 'update' | 'get' | 'list';
  payload: Record<string, unknown>;
  expectedResult: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_PAYLOADS: DirtyDozenCase[] = [
  {
    id: 1,
    name: 'Self-Admin Escalation',
    collection: '/users/attacker',
    operation: 'create',
    payload: { uid: 'attacker', role: 'super_admin', displayName: 'Attacker' },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Role Mutation on Update',
    collection: '/users/user123',
    operation: 'update',
    payload: { role: 'takmir' },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Shadow Field Injection',
    collection: '/products/prod1',
    operation: 'create',
    payload: { name: 'Kopi Halal', isFeaturedOverride: true },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'PII Cross-User Read',
    collection: '/users/victim/private/info',
    operation: 'get',
    payload: {},
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Unverified Email Write',
    collection: '/products/prod2',
    operation: 'create',
    payload: { name: 'Kurma', email_verified: false },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Negative Price Poisoning',
    collection: '/products/prod3',
    operation: 'create',
    payload: { name: 'Madu', priceIdr: -1000, stock: -1 },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Path ID Poisoning',
    collection: '/products/invalid$id!@#',
    operation: 'create',
    payload: { name: 'Invalid ID' },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Client Timestamp Spoofing',
    collection: '/transactions/tx1',
    operation: 'create',
    payload: { amountIdr: 50000, createdAt: '2020-01-01T00:00:00Z' },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Terminal Ledger Tampering',
    collection: '/transactions/txVerified',
    operation: 'update',
    payload: { amountIdr: 99999999, blockHash: '0'.repeat(64) },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Orphaned Jamaah PII Write',
    collection: '/jamaah/missingMember/private/contact',
    operation: 'create',
    payload: { phone: '08123456789' },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Array Element Type Poisoning',
    collection: '/products/prod4',
    operation: 'create',
    payload: { syncChannels: [12345] },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Blanket List Scraping',
    collection: '/jamaah',
    operation: 'list',
    payload: {},
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 13,
    name: 'Inactive QRIS Draft Scraping',
    collection: '/qrisProfiles',
    operation: 'list',
    payload: { status: 'inactive', ownerId: 'otherUser' },
    expectedResult: 'PERMISSION_DENIED',
  },
];
