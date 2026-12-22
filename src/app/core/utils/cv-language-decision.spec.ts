import { describe, expect, it } from 'vitest';
import { createGlobantAiLeadE2eDraft } from '../testing/cv-e2e-fixture';
import {
  buildDraftLanguageDecisionInput,
  draftAlreadyInLanguage,
  parseDraftLanguageDecision,
} from './cv-language-decision';

describe('cv-language-decision (Gemini Decision 2)', () => {
  const draft = createGlobantAiLeadE2eDraft();

  it('builds a compact input with the resume content', () => {
    const input = buildDraftLanguageDecisionInput(draft);
    expect(input).toContain('career:');
    expect(input).toContain('summary:');
    expect(input).toContain('experience:');
    expect(input).toContain('education:');
    expect(input).toContain('skills:');
  });

  it('parses the choice language and confidence', () => {
    const parsed = parseDraftLanguageDecision({
      language: { type: 'choice', choice: 'en', confidence: 0.97, probabilities: { en: 0.97, es: 0.03 } },
    });
    expect(parsed).toEqual({ language: 'en', confidence: 0.97, probabilities: { en: 0.97, es: 0.03 } });
  });

  it('normalizes region-style choices and rejects unknown answers', () => {
    expect(parseDraftLanguageDecision({ language: { choice: 'en-US', confidence: 0.9 } })?.language).toBe('en');
    expect(parseDraftLanguageDecision({ language: { choice: 'fr', confidence: 0.9 } })).toBeNull();
    expect(parseDraftLanguageDecision({})).toBeNull();
  });

  it('skips localization only when language matches with enough confidence', () => {
    expect(draftAlreadyInLanguage(draft, { language: 'en', confidence: 0.9, probabilities: {} })).toBe(true);
    expect(draftAlreadyInLanguage(draft, { language: 'en', confidence: 0.79, probabilities: {} })).toBe(false);
    expect(draftAlreadyInLanguage(draft, { language: 'es', confidence: 0.99, probabilities: {} })).toBe(false);
    expect(draftAlreadyInLanguage(draft, null)).toBe(false);
  });
});
