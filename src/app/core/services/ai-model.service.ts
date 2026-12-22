import { Injectable, signal } from '@angular/core';
import type { CvModelChoice } from '../models/cv.models';

export interface AiModelOption {
  value: CvModelChoice;
  label: string;
  description: string;
}

/** Modelos gratuitos de Google AI Studio disponibles para generar el CV. */
export const AI_MODEL_OPTIONS: readonly AiModelOption[] = [
  {
    value: 'auto',
    label: 'Automático (recomendado)',
    description:
      'Prueba primero Gemini 4 Helium, luego Gemini 4 Hydrogen y al final el respaldo gratuito de OpenRouter.',
  },
  {
    value: 'gemini-helium',
    label: 'Gemini 4 Helium',
    description: 'El más capaz del free tier; mejor redacción, algo más lento que Flash-Lite.',
  },
  {
    value: 'gemini-4-hydrogen',
    label: 'Gemini 4 Hydrogen',
    description: 'Segunda prioridad: buena calidad con menos consumo que Helium.',
  },
  {
    value: 'gemini-3.5-flash-lite',
    label: 'Gemini 3.5 Flash-Lite',
    description: 'El más rápido y de mayor cuota gratuita; ideal si buscas velocidad.',
  },
];

const STORAGE_PREFIX = 'cv-ai:gemini-model:';
const VALID_VALUES = new Set<CvModelChoice>(AI_MODEL_OPTIONS.map((option) => option.value));

@Injectable({
  providedIn: 'root',
})
export class AiModelService {
  private readonly currentUser = signal<string | null>(null);
  private readonly selected = signal<CvModelChoice>('auto');

  readonly selectedModel = this.selected.asReadonly();
  readonly options = AI_MODEL_OPTIONS;

  /** Carga la preferencia guardada para el usuario (localStorage, sin datos sensibles). */
  loadForUser(userId: string | null): void {
    this.currentUser.set(userId);
    if (!userId) {
      this.selected.set('auto');
      return;
    }
    this.selected.set(this.readPreference(userId));
  }

  setModel(value: CvModelChoice): void {
    const next = VALID_VALUES.has(value) ? value : 'auto';
    this.selected.set(next);
    const userId = this.currentUser();
    if (!userId) return;
    try {
      localStorage.setItem(STORAGE_PREFIX + userId, next);
    } catch {
      // localStorage no disponible (modo privado): la preferencia vive solo en memoria.
    }
  }

  /** Modelo a enviar al servidor, o undefined para usar el orden automático. */
  requestModel(): string | undefined {
    const value = this.selected();
    return value === 'auto' ? undefined : value;
  }

  private readPreference(userId: string): CvModelChoice {
    try {
      const raw = localStorage.getItem(STORAGE_PREFIX + userId) as CvModelChoice | null;
      return raw && VALID_VALUES.has(raw) ? raw : 'auto';
    } catch {
      return 'auto';
    }
  }
}
