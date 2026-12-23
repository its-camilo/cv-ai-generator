import { describe, expect, it } from 'vitest';
import {
  CV_RETENTION_DAYS,
  filterWithinRetention,
  isCvExpired,
  purgeExpiredCvs,
  retentionCutoff,
  type CvRetentionStore,
} from './cv-retention';

const NOW = new Date('2026-12-22T12:00:00.000Z');
const DAY = 24 * 60 * 60 * 1000;

function daysAgo(days: number, base: Date = NOW): string {
  return new Date(base.getTime() - days * DAY).toISOString();
}

describe('retención de CVs: corte de 30 días', () => {
  it('usa 30 días de retención', () => {
    expect(CV_RETENTION_DAYS).toBe(30);
    expect(retentionCutoff(NOW).toISOString()).toBe('2026-11-22T12:00:00.000Z');
  });

  it('conserva un CV de 29 días', () => {
    expect(isCvExpired(daysAgo(29), NOW)).toBe(false);
  });

  it('conserva un CV justo en el borde de 30 días exactos', () => {
    expect(isCvExpired(daysAgo(30), NOW)).toBe(false);
  });

  it('borra un CV de 30 días y 1 milisegundo', () => {
    const created = new Date(NOW.getTime() - 30 * DAY - 1).toISOString();
    expect(isCvExpired(created, NOW)).toBe(true);
  });

  it('borra un CV de 31 días', () => {
    expect(isCvExpired(daysAgo(31), NOW)).toBe(true);
  });

  it('acepta Date además de string ISO', () => {
    expect(isCvExpired(new Date(NOW.getTime() - 31 * DAY), NOW)).toBe(true);
    expect(isCvExpired(new Date(NOW.getTime() - 29 * DAY), NOW)).toBe(false);
  });
});

describe('retención de CVs: listado sin vencidos', () => {
  it('excluye los CVs vencidos aunque la limpieza no haya corrido', () => {
    const items = [
      { id: 'hoy', createdAt: daysAgo(0) },
      { id: 'dia-29', createdAt: daysAgo(29) },
      { id: 'dia-30', createdAt: daysAgo(30) },
      { id: 'dia-31', createdAt: daysAgo(31) },
      { id: 'dia-90', createdAt: daysAgo(90) },
    ];

    const visible = filterWithinRetention(items, NOW).map((item) => item.id);

    expect(visible).toEqual(['hoy', 'dia-29', 'dia-30']);
  });

  it('devuelve lista vacía si todos los CVs vencieron', () => {
    expect(filterWithinRetention([{ createdAt: daysAgo(45) }], NOW)).toEqual([]);
  });
});

interface FakeGeneration {
  id: string;
  userId: string;
  storagePath: string | null;
  createdAt: string;
}

interface FakeLink {
  id: string;
  userId: string;
  generationId: string | null;
  storagePath: string;
  createdAt: string;
}

/** Store en memoria que registra el orden de cada operación. */
function createFakeStore(
  state: { generations: FakeGeneration[]; links: FakeLink[]; files: Set<string> },
  options: { failPaths?: string[] } = {},
) {
  const ops: string[] = [];
  const failPaths = new Set(options.failPaths ?? []);

  const store: CvRetentionStore = {
    async findExpiredGenerations(userId, cutoffIso) {
      return state.generations
        .filter((g) => g.userId === userId && g.createdAt < cutoffIso)
        .map((g) => ({ id: g.id, storagePath: g.storagePath }));
    },
    async findShareLinks(userId, generationIds, cutoffIso) {
      const ids = new Set(generationIds);
      return state.links
        .filter(
          (l) =>
            l.userId === userId &&
            ((l.generationId !== null && ids.has(l.generationId)) ||
              (l.generationId === null && l.createdAt < cutoffIso)),
        )
        .map((l) => ({ id: l.id, storagePath: l.storagePath }));
    },
    async deleteShareLinks(linkIds) {
      ops.push('links');
      const before = state.links.length;
      state.links = state.links.filter((l) => !linkIds.includes(l.id));
      return before - state.links.length;
    },
    async removeFiles(paths) {
      ops.push('storage');
      const failed: string[] = [];
      let removed = 0;
      for (const path of paths) {
        if (failPaths.has(path)) {
          failed.push(path);
          continue;
        }
        // Un archivo ausente no es error: simplemente no cuenta como borrado.
        if (state.files.delete(path)) removed++;
      }
      return { removed, failed };
    },
    async deleteGenerations(ids) {
      ops.push('generations');
      const before = state.generations.length;
      state.generations = state.generations.filter((g) => !ids.includes(g.id));
      return before - state.generations.length;
    },
  };

  return { store, ops, state };
}

describe('purgeExpiredCvs', () => {
  const USER = 'user-a';
  const OTHER = 'user-b';

  function seed() {
    const files = new Set([
      'user-a/viejo-1.pdf',
      'user-a/viejo-1-enlace.pdf',
      'user-a/reciente.pdf',
      'user-a/huerfano-enlace.pdf',
      'user-b/ajeno.pdf',
    ]);
    return {
      files,
      generations: [
        { id: 'viejo-1', userId: USER, storagePath: 'user-a/viejo-1.pdf', createdAt: daysAgo(31) },
        { id: 'viejo-web', userId: USER, storagePath: null, createdAt: daysAgo(40) },
        {
          id: 'reciente',
          userId: USER,
          storagePath: 'user-a/reciente.pdf',
          createdAt: daysAgo(29),
        },
        { id: 'ajeno', userId: OTHER, storagePath: 'user-b/ajeno.pdf', createdAt: daysAgo(60) },
      ] satisfies FakeGeneration[],
      links: [
        {
          id: 'link-viejo',
          userId: USER,
          generationId: 'viejo-1',
          storagePath: 'user-a/viejo-1-enlace.pdf',
          createdAt: daysAgo(31),
        },
        {
          id: 'link-reciente',
          userId: USER,
          generationId: 'reciente',
          storagePath: 'user-a/reciente.pdf',
          createdAt: daysAgo(2),
        },
        {
          id: 'link-huerfano-viejo',
          userId: USER,
          generationId: null,
          storagePath: 'user-a/huerfano-enlace.pdf',
          createdAt: daysAgo(35),
        },
        {
          id: 'link-ajeno',
          userId: OTHER,
          generationId: 'ajeno',
          storagePath: 'user-b/ajeno.pdf',
          createdAt: daysAgo(60),
        },
      ] satisfies FakeLink[],
    };
  }

  it('borra enlaces, luego archivos y luego registros, solo de los vencidos del usuario', async () => {
    const seeded = seed();
    const { store, ops, state } = createFakeStore(seeded);

    const result = await purgeExpiredCvs(store, USER, NOW);

    expect(ops).toEqual(['links', 'storage', 'generations']);
    expect(result).toEqual({ generations: 2, shareLinks: 2, files: 3, filesFailed: 0 });

    expect(state.generations.map((g) => g.id)).toEqual(['reciente', 'ajeno']);
    expect(state.links.map((l) => l.id)).toEqual(['link-reciente', 'link-ajeno']);
    expect([...state.files].sort()).toEqual(['user-a/reciente.pdf', 'user-b/ajeno.pdf']);
  });

  it('tolera archivos ya ausentes sin abortar la limpieza', async () => {
    const seeded = seed();
    seeded.files.delete('user-a/viejo-1.pdf');
    const { store, state } = createFakeStore(seeded);

    const result = await purgeExpiredCvs(store, USER, NOW);

    expect(result.generations).toBe(2);
    expect(result.files).toBe(2);
    expect(result.filesFailed).toBe(0);
    expect(state.generations.map((g) => g.id)).toEqual(['reciente', 'ajeno']);
  });

  it('conserva el registro de un CV cuyo PDF no se pudo borrar, para reintentar después', async () => {
    const seeded = seed();
    const { store, state } = createFakeStore(seeded, { failPaths: ['user-a/viejo-1.pdf'] });

    const result = await purgeExpiredCvs(store, USER, NOW);

    expect(result.filesFailed).toBe(1);
    expect(result.generations).toBe(1);
    expect(state.generations.map((g) => g.id)).toEqual(['viejo-1', 'reciente', 'ajeno']);
  });

  it('no borra nada si no hay CVs vencidos', async () => {
    const seeded = seed();
    seeded.generations = seeded.generations.filter((g) => g.id === 'reciente');
    seeded.links = seeded.links.filter((l) => l.id === 'link-reciente');
    const { store, ops } = createFakeStore(seeded);

    const result = await purgeExpiredCvs(store, USER, NOW);

    expect(result).toEqual({ generations: 0, shareLinks: 0, files: 0, filesFailed: 0 });
    expect(ops).toEqual(['links', 'generations']);
  });
});
