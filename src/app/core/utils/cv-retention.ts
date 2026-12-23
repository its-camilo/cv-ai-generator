import type { SupabaseClient } from '@supabase/supabase-js';

/** Días que se conserva un CV del historial desde su created_at. */
export const CV_RETENTION_DAYS = 30;

const DAY_MS = 24 * 60 * 60 * 1000;
const CHUNK_SIZE = 100;
const CV_BUCKET = 'cvs';

export interface RetentionGeneration {
  id: string;
  storagePath: string | null;
}

export interface RetentionShareLink {
  id: string;
  storagePath: string;
}

export interface RetentionPurgeResult {
  generations: number;
  shareLinks: number;
  files: number;
  filesFailed: number;
}

/**
 * Operaciones que necesita la limpieza. Todas deben ir limitadas al usuario indicado.
 * Separa la lógica de orden y tolerancia del acceso a Supabase para poder probarla.
 */
export interface CvRetentionStore {
  findExpiredGenerations(userId: string, cutoffIso: string): Promise<RetentionGeneration[]>;
  findShareLinks(
    userId: string,
    generationIds: string[],
    cutoffIso: string,
  ): Promise<RetentionShareLink[]>;
  deleteShareLinks(ids: string[]): Promise<number>;
  /** Borra objetos del bucket. Devuelve cuántos existían y las rutas que fallaron por error real. */
  removeFiles(paths: string[]): Promise<{ removed: number; failed: string[] }>;
  deleteGenerations(ids: string[]): Promise<number>;
}

/** Límite de antigüedad: un CV creado antes de este instante ya venció. */
export function retentionCutoff(now: Date = new Date()): Date {
  return new Date(now.getTime() - CV_RETENTION_DAYS * DAY_MS);
}

/**
 * Un CV vence solo si su antigüedad supera los 30 días. Exactamente 30 días se conserva;
 * a partir de 30 días y un milisegundo se borra. Equivale a `created_at < now() - 30 days`.
 */
export function isCvExpired(createdAt: string | Date, now: Date = new Date()): boolean {
  const created =
    typeof createdAt === 'string' ? new Date(createdAt).getTime() : createdAt.getTime();
  return created < retentionCutoff(now).getTime();
}

/** Quita del listado los CVs vencidos, aunque la limpieza todavía no haya corrido. */
export function filterWithinRetention<T extends { createdAt: string }>(
  items: T[],
  now: Date = new Date(),
): T[] {
  return items.filter((item) => !isCvExpired(item.createdAt, now));
}

/**
 * Borra los CVs vencidos del usuario en este orden: enlaces compartidos, archivos de Storage
 * (PDF del CV y PDF de cada enlace) y, por último, los registros de cv_generations.
 * Los archivos ya ausentes no son error. Si Storage falla para un CV, su registro se conserva
 * para reintentarlo en la siguiente limpieza.
 */
export async function purgeExpiredCvs(
  store: CvRetentionStore,
  userId: string,
  now: Date = new Date(),
): Promise<RetentionPurgeResult> {
  const cutoffIso = retentionCutoff(now).toISOString();

  const generations = await store.findExpiredGenerations(userId, cutoffIso);
  const generationIds = generations.map((gen) => gen.id);
  const links = await store.findShareLinks(userId, generationIds, cutoffIso);

  // 1. Enlaces: primero, para que nadie pueda abrir el PDF mientras se borra.
  const shareLinks = await store.deleteShareLinks(links.map((link) => link.id));

  // 2. Archivos: PDF de cada CV generado y PDF de cada enlace.
  const paths = unique([
    ...generations.map((gen) => gen.storagePath),
    ...links.map((link) => link.storagePath),
  ]);
  const { removed, failed } = paths.length
    ? await store.removeFiles(paths)
    : { removed: 0, failed: [] as string[] };
  const failedPaths = new Set(failed);

  // 3. Registros: se omiten los CVs cuyo PDF no pudo borrarse.
  const generationsToDelete = generations
    .filter((gen) => !gen.storagePath || !failedPaths.has(gen.storagePath))
    .map((gen) => gen.id);
  const deletedGenerations = await store.deleteGenerations(generationsToDelete);

  return {
    generations: deletedGenerations,
    shareLinks,
    files: removed,
    filesFailed: failed.length,
  };
}

/**
 * Limpieza oportunista para el cliente o el servidor MCP. Nunca lanza: si falla, el listado
 * sigue funcionando porque el filtro por fecha oculta igualmente los CVs vencidos.
 */
export async function runRetentionCleanup(client: SupabaseClient, userId: string): Promise<void> {
  try {
    const result = await purgeExpiredCvs(createSupabaseRetentionStore(client), userId);
    console.info('[cv-retention] limpieza', result);
  } catch (error) {
    console.warn('[cv-retention] la limpieza falló; el listado oculta los CVs vencidos', error);
  }
}

/**
 * Adaptador de Supabase. Con sesión de usuario respeta RLS. Con service role, cada consulta
 * sigue filtrada por user_id y por la fecha de corte.
 */
export function createSupabaseRetentionStore(client: SupabaseClient): CvRetentionStore {
  return {
    async findExpiredGenerations(userId, cutoffIso) {
      const { data, error } = await client
        .from('cv_generations')
        .select('id, storage_path')
        .eq('user_id', userId)
        .lt('created_at', cutoffIso);
      if (error) throw error;
      return ((data ?? []) as Array<{ id: string; storage_path: string | null }>).map((row) => ({
        id: row.id,
        storagePath: row.storage_path,
      }));
    },

    async findShareLinks(userId, generationIds, cutoffIso) {
      const found = new Map<string, RetentionShareLink>();
      const collect = (rows: Array<{ id: string; storage_path: string }>) => {
        for (const row of rows) found.set(row.id, { id: row.id, storagePath: row.storage_path });
      };

      for (const chunk of chunks(generationIds)) {
        const { data, error } = await client
          .from('cv_share_links')
          .select('id, storage_path')
          .eq('user_id', userId)
          .in('generation_id', chunk);
        if (error) throw error;
        collect((data ?? []) as Array<{ id: string; storage_path: string }>);
      }

      // Enlaces sin CV asociado (el CV se borró a mano y el enlace quedó sin generation_id).
      const { data, error } = await client
        .from('cv_share_links')
        .select('id, storage_path')
        .eq('user_id', userId)
        .is('generation_id', null)
        .lt('created_at', cutoffIso);
      if (error) throw error;
      collect((data ?? []) as Array<{ id: string; storage_path: string }>);

      return [...found.values()];
    },

    async deleteShareLinks(ids) {
      let deleted = 0;
      for (const chunk of chunks(ids)) {
        const { data, error } = await client
          .from('cv_share_links')
          .delete()
          .in('id', chunk)
          .select('id');
        if (error) throw error;
        deleted += data?.length ?? 0;
      }
      return deleted;
    },

    async removeFiles(paths) {
      let removed = 0;
      const failed: string[] = [];
      for (const chunk of chunks(paths)) {
        const { data, error } = await client.storage.from(CV_BUCKET).remove(chunk);
        if (error) {
          failed.push(...chunk);
          continue;
        }
        removed += data?.length ?? 0;
      }
      return { removed, failed };
    },

    async deleteGenerations(ids) {
      let deleted = 0;
      for (const chunk of chunks(ids)) {
        const { data, error } = await client
          .from('cv_generations')
          .delete()
          .in('id', chunk)
          .select('id');
        if (error) throw error;
        deleted += data?.length ?? 0;
      }
      return deleted;
    },
  };
}

function unique(values: Array<string | null>): string[] {
  return [...new Set(values.filter((value): value is string => !!value))];
}

function chunks<T>(values: T[]): T[][] {
  const result: T[][] = [];
  for (let i = 0; i < values.length; i += CHUNK_SIZE) {
    result.push(values.slice(i, i + CHUNK_SIZE));
  }
  return result;
}
