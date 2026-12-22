/** Días de vigencia del enlace; null = sin caducidad. */
export type ShareExpiryDays = 7 | 30 | null;

export const SHARE_EXPIRY_OPTIONS: ReadonlyArray<{ value: ShareExpiryDays; label: string }> = [
  { value: 7, label: '7 días' },
  { value: 30, label: '30 días' },
  { value: null, label: 'Sin caducidad' },
];

/** Expiración ISO para un enlace; null cuando no caduca. */
export function shareExpiryToIso(days: ShareExpiryDays, now = new Date()): string | null {
  if (days === null) return null;
  return new Date(now.getTime() + days * 24 * 60 * 60 * 1000).toISOString();
}

/** Un enlace está activo si no fue revocado y no pasó su fecha de caducidad. */
export function isShareLinkActive(
  row: { revoked_at: string | null; expires_at: string | null },
  now = new Date(),
): boolean {
  if (row.revoked_at) return false;
  if (row.expires_at && new Date(row.expires_at).getTime() <= now.getTime()) return false;
  return true;
}
