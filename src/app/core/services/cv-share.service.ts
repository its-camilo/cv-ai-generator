import { inject, Injectable } from '@angular/core';
import { formatSupabaseError } from '../utils/supabase-error';
import {
  isShareLinkActive,
  SHARE_EXPIRY_OPTIONS,
  shareExpiryToIso,
  type ShareExpiryDays,
} from '../utils/cv-share';
import { SupabaseService } from './supabase.service';

const CV_BUCKET = 'cvs';

export { SHARE_EXPIRY_OPTIONS, shareExpiryToIso, isShareLinkActive };
export type { ShareExpiryDays };

export interface CvShareLink {
  id: string;
  token: string;
  url: string;
  fileName: string;
  expiresAt: string | null;
  createdAt: string;
  revokedAt: string | null;
  active: boolean;
}

interface CvShareLinkRow {
  id: string;
  token: string;
  file_name: string;
  expires_at: string | null;
  created_at: string;
  revoked_at: string | null;
}

export interface CreateShareLinkOptions {
  expiryDays: ShareExpiryDays;
  generationId?: string | null;
}

@Injectable({
  providedIn: 'root',
})
export class CvShareService {
  private readonly supabase = inject(SupabaseService);

  /**
   * Sube el PDF a la carpeta del usuario y crea un enlace público `/share/<token>`.
   * La resolución a URL firmada ocurre en el servidor y respeta caducidad y revocación.
   */
  async uploadAndCreateLink(
    pdf: Blob,
    safeFileName: string,
    options: CreateShareLinkOptions,
  ): Promise<CvShareLink> {
    const user = await this.supabase.waitForAuth();
    if (!user) throw new Error('Inicia sesión para generar el enlace.');

    const client = this.supabase.getClient();
    const path = `${user.id}/${safeFileName}-${Date.now()}.pdf`;

    const { error: uploadError } = await client.storage
      .from(CV_BUCKET)
      .upload(path, pdf, { contentType: 'application/pdf', upsert: false });
    if (uploadError) throw uploadError;

    const token = generateShareToken();
    const { data, error } = await client
      .from('cv_share_links')
      .insert({
        user_id: user.id,
        generation_id: options.generationId ?? null,
        token,
        storage_path: path,
        file_name: `${safeFileName}.pdf`,
        expires_at: shareExpiryToIso(options.expiryDays),
      })
      .select('id, token, file_name, expires_at, created_at, revoked_at')
      .single();

    if (error || !data) {
      throw new Error(formatSupabaseError(error ?? 'No se pudo crear el enlace.'));
    }

    return toShareLink(data as CvShareLinkRow);
  }

  /** Enlaces activos del usuario; si se pasa generationId, solo los de ese CV. */
  async listLinks(generationId?: string | null): Promise<CvShareLink[]> {
    const client = this.supabase.getClient();
    let query = client
      .from('cv_share_links')
      .select('id, token, file_name, expires_at, created_at, revoked_at')
      .is('revoked_at', null)
      .order('created_at', { ascending: false })
      .limit(30);

    if (generationId) {
      query = query.eq('generation_id', generationId);
    }

    const { data, error } = await query;
    if (error) throw new Error(formatSupabaseError(error));

    const now = new Date();
    return ((data ?? []) as CvShareLinkRow[])
      .filter((row) => isShareLinkActive(row, now))
      .map((row) => toShareLink(row, now));
  }

  async revokeLink(id: string): Promise<void> {
    const client = this.supabase.getClient();
    const { error } = await client
      .from('cv_share_links')
      .update({ revoked_at: new Date().toISOString() })
      .eq('id', id)
      .is('revoked_at', null);
    if (error) throw new Error(formatSupabaseError(error));
  }
}

function toShareLink(row: CvShareLinkRow, now = new Date()): CvShareLink {
  return {
    id: row.id,
    token: row.token,
    url: buildShareUrl(row.token),
    fileName: row.file_name,
    expiresAt: row.expires_at,
    createdAt: row.created_at,
    revokedAt: row.revoked_at,
    active: isShareLinkActive(row, now),
  };
}

function buildShareUrl(token: string): string {
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  return `${origin}/share/${token}`;
}

/** Token URL-safe de 128 bits (base64url sin relleno). */
function generateShareToken(): string {
  const bytes = new Uint8Array(16);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
