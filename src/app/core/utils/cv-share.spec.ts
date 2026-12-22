import { describe, expect, it } from 'vitest';
import { isShareLinkActive, shareExpiryToIso } from './cv-share';

describe('cv-share helpers', () => {
  const now = new Date('2026-12-22T12:00:00.000Z');

  it('computes expiry dates for 7 and 30 days', () => {
    expect(shareExpiryToIso(7, now)).toBe('2026-12-29T12:00:00.000Z');
    expect(shareExpiryToIso(30, now)).toBe('2027-01-21T12:00:00.000Z');
  });

  it('keeps links without expiry valid', () => {
    expect(shareExpiryToIso(null, now)).toBeNull();
    expect(isShareLinkActive({ revoked_at: null, expires_at: null }, now)).toBe(true);
  });

  it('rejects revoked or expired links', () => {
    expect(isShareLinkActive({ revoked_at: '2026-12-21T00:00:00.000Z', expires_at: null }, now)).toBe(false);
    expect(isShareLinkActive({ revoked_at: null, expires_at: '2026-12-22T11:59:59.000Z' }, now)).toBe(false);
    expect(isShareLinkActive({ revoked_at: null, expires_at: '2026-12-22T12:00:01.000Z' }, now)).toBe(true);
  });
});
