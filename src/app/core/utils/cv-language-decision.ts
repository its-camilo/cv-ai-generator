import type { GeneratedCvDraft } from '../models/cv.models';

/** Umbral de confianza para aceptar la decisión sin llamar a la localización. */
export const LANGUAGE_DECISION_MIN_CONFIDENCE = 0.8;

export const DRAFT_LANGUAGE_QUESTION_KEY = 'language';

export const DRAFT_LANGUAGE_QUESTION = {
  type: 'choice' as const,
  instructions:
    'Which language is the resume content below primarily written in? Look at the headline, summary, work and education descriptions, and skills.',
  criteria: {
    es: 'The resume content is predominantly written in Spanish.',
    en: 'The resume content is predominantly written in English.',
  },
};

export interface DraftLanguageDecision {
  language: 'es' | 'en';
  confidence: number;
  probabilities: Record<string, number>;
}

/** Texto compacto del borrador para clasificar su idioma (sin datos de contacto). */
export function buildDraftLanguageDecisionInput(draft: GeneratedCvDraft): string {
  const lines: string[] = [
    `career: ${draft.carrera}`,
    `summary: ${draft.sobreMi}`,
    ...draft.experiencias.map(
      (exp) => `experience: ${[exp.lugar, exp.cargo, exp.descripcion].filter(Boolean).join(' | ')}`,
    ),
    ...draft.educaciones.map(
      (edu) => `education: ${[edu.lugar, edu.titulo, edu.nota].filter(Boolean).join(' | ')}`,
    ),
    ...draft.habilidadesLineas.map((line) => `skills: ${line}`),
  ];
  return lines.filter((line) => line.trim().length > 0).join('\n').slice(0, 12_000);
}

/** Lee la respuesta `choice` del Decisions API para la pregunta de idioma. */
export function parseDraftLanguageDecision(
  answers: Record<string, unknown> | null | undefined,
): DraftLanguageDecision | null {
  if (!answers) return null;
  const raw = answers[DRAFT_LANGUAGE_QUESTION_KEY] as
    | { type?: string; choice?: unknown; confidence?: unknown; probabilities?: unknown }
    | undefined;
  if (!raw) return null;

  const choice = typeof raw.choice === 'string' ? raw.choice.trim().toLowerCase() : '';
  // El API ordena las claves opciones y puede responder con la variante regional (es/en).
  const normalized = choice.startsWith('es') ? 'es' : choice.startsWith('en') ? 'en' : '';
  if (!normalized) return null;

  const confidence =
    typeof raw.confidence === 'number' && Number.isFinite(raw.confidence) ? raw.confidence : 0;
  const probabilities: Record<string, number> = {};
  if (raw.probabilities && typeof raw.probabilities === 'object' && !Array.isArray(raw.probabilities)) {
    for (const [key, value] of Object.entries(raw.probabilities as Record<string, unknown>)) {
      if (typeof value === 'number' && Number.isFinite(value)) probabilities[key] = value;
    }
  }

  return { language: normalized, confidence, probabilities };
}

/**
 * True si el borrador ya está en el idioma pedido según Gemini Decision 2 con confianza suficiente.
 * Si es true nos ahorramos la llamada de generación que localiza todo el contenido.
 */
export function draftAlreadyInLanguage(
  draft: GeneratedCvDraft,
  decision: DraftLanguageDecision | null,
): boolean {
  if (!decision) return false;
  if (decision.confidence < LANGUAGE_DECISION_MIN_CONFIDENCE) return false;
  if (decision.language !== draft.language) return false;
  // Un borrador vacío no sirve: la decisión pudo ser ruido.
  return buildDraftLanguageDecisionInput(draft).trim().length > 0;
}
