// Security Rules Specification Test Cases (Dirty Dozen Verification)
export const DIRTY_DOZEN_CASES = [
  { id: 1, name: 'Unauthenticated profile write', path: 'users/u1', op: 'create', expected: 'PERMISSION_DENIED' },
  { id: 2, name: 'Self-assigned admin role on create', path: 'users/u1', op: 'create', payload: { role: 'admin' }, expected: 'PERMISSION_DENIED' },
  { id: 3, name: 'Shadow field injection on profile update', path: 'users/u1', op: 'update', payload: { isVip: true }, expected: 'PERMISSION_DENIED' },
  { id: 4, name: 'Cross-user PII read', path: 'users/u1/private/info', op: 'get', actor: 'u2', expected: 'PERMISSION_DENIED' },
  { id: 5, name: 'Cross-user booking list', path: 'users/u1/bookings', op: 'list', actor: 'u2', expected: 'PERMISSION_DENIED' },
  { id: 6, name: 'Forged createdAt timestamp', path: 'reviews/r1', op: 'create', payload: { createdAt: '2020-01-01T00:00:00Z' }, expected: 'PERMISSION_DENIED' },
  { id: 7, name: 'Invalid document ID characters', path: 'reviews/invalid!@#id', op: 'create', expected: 'PERMISSION_DENIED' },
  { id: 8, name: 'Out-of-bounds review rating', path: 'reviews/r1', op: 'create', payload: { rating: 99 }, expected: 'PERMISSION_DENIED' },
  { id: 9, name: 'Oversized review comment payload', path: 'reviews/r1', op: 'create', payload: { commentLength: 50000 }, expected: 'PERMISSION_DENIED' },
  { id: 10, name: 'Spoofed review author userId', path: 'reviews/r1', op: 'create', actor: 'u2', payload: { userId: 'u1' }, expected: 'PERMISSION_DENIED' },
  { id: 11, name: 'Re-activating cancelled booking', path: 'users/u1/bookings/b1', op: 'update', payload: { bookingStatus: 'Confirmed' }, expected: 'PERMISSION_DENIED' },
  { id: 12, name: 'Non-admin restoring hidden review', path: 'reviews/r1', op: 'update', actor: 'u1', payload: { status: 'approved' }, expected: 'PERMISSION_DENIED' }
];
