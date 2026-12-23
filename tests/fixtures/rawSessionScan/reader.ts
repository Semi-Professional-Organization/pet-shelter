// A fixture for tests/unit/security/verifiedSessionOnly.test.ts: never imported, only scanned.
export function who(getCurrentSession: () => unknown): unknown {
  return getCurrentSession();
}
