import { inject, Injectable } from '@angular/core';
import { User } from '@supabase/supabase-js';
import type { CvLanguage, GeneratedCvDraft } from '../models/cv.models';
import { filterWithinRetention, retentionCutoff, runRetentionCleanup } from '../utils/cv-retention';
import { formatSupabaseError } from '../utils/supabase-error';
import { SupabaseService } from './supabase.service';

export interface CvHistoryItem {
  id: string;
  pdfFileName: string;
  empresaSlug: string | null;
  language: CvLanguage;
  ofertaTexto: string | null;
  sobreMiPreview: string | null;
  createdAt: string;
  storagePath: string | null;
  draft: GeneratedCvDraft | null;
}

interface CvHistoryRow {
  id: string;
  pdf_file_name: string;
  empresa_slug: string | null;
  language: string;
  oferta_texto: string | null;
  sobre_mi_preview: string | null;
  created_at: string;
  storage_path: string | null;
  draft: GeneratedCvDraft | null;
}

const CV_BUCKET = 'cvs';

@Injectable({
  providedIn: 'root',
})
export class CvHistoryService {
  private readonly auth = inject(SupabaseService);
  private readonly supabase = this.auth.getClient();

  /**
   * Guarda el borrador generado en el historial. No interrumpe la generación si falla
   * (p. ej. si aún no se aplicó la migración en Supabase): devuelve null.
   */
  async saveGeneratedDraft(user: User, draft: GeneratedCvDraft): Promise<string | null> {
    try {
      const { data, error } = await this.supabase
        .from('cv_generations')
        .insert({
          user_id: user.id,
          storage_path: null,
          pdf_file_name: draft.pdfFileName,
          empresa_slug: draft.empresaSlug,
          language: draft.language,
          sobre_mi_preview: draft.sobreMi.slice(0, 400),
          oferta_texto: draft.ofertaTexto.slice(0, 12_000),
          draft,
        })
        .select('id')
        .single();

      if (error) throw error;
      return (data as { id: string } | null)?.id ?? null;
    } catch (error) {
      console.warn('[cv-history] No se pudo guardar el CV en el historial:', formatSupabaseError(error));
      return null;
    }
  }

  /**
   * Lista los CVs de los últimos 30 días. Antes de listar, borra los vencidos del propio usuario
   * con su sesión (RLS). Si la limpieza falla, el filtro por fecha igualmente los oculta.
   */
  async listRecent(limit = 20): Promise<CvHistoryItem[]> {
    const user = await this.auth.waitForAuth();
    if (user) await runRetentionCleanup(this.supabase, user.id);

    const { data, error } = await this.supabase
      .from('cv_generations')
      .select(
        'id, pdf_file_name, empresa_slug, language, oferta_texto, sobre_mi_preview, created_at, storage_path, draft',
      )
      .gte('created_at', retentionCutoff().toISOString())
      .order('created_at', { ascending: false })
      .limit(Math.min(50, Math.max(1, limit)));

    if (error) throw new Error(formatSupabaseError(error));
    const items: CvHistoryItem[] = ((data ?? []) as CvHistoryRow[]).map((row) => ({
      id: row.id,
      pdfFileName: row.pdf_file_name,
      empresaSlug: row.empresa_slug,
      language: row.language === 'en' ? 'en' : 'es',
      ofertaTexto: row.oferta_texto,
      sobreMiPreview: row.sobre_mi_preview,
      createdAt: row.created_at,
      storagePath: row.storage_path,
      draft: row.draft ?? null,
    }));
    return filterWithinRetention(items);
  }

  /** Elimina una entrada del historial y, si tiene PDF en Storage, borra el objeto (best effort). */
  async deleteGeneration(item: Pick<CvHistoryItem, 'id' | 'storagePath'>): Promise<void> {
    const { error } = await this.supabase.from('cv_generations').delete().eq('id', item.id);
    if (error) throw new Error(formatSupabaseError(error));

    if (item.storagePath) {
      const { error: removeError } = await this.supabase.storage
        .from(CV_BUCKET)
        .remove([item.storagePath]);
      if (removeError) {
        console.warn('[cv-history] No se pudo borrar el PDF de Storage:', removeError.message);
      }
    }
  }
}
