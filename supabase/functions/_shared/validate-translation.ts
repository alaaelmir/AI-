// Pure validation for translations (ADR 0016). No Deno/Node APIs (see validate-doc.ts).

export const LANGUAGES = { fr: 'French', ar: 'Arabic' } as const;
export type Language = keyof typeof LANGUAGES;

export const isLanguage = (v: unknown): v is Language => typeof v === 'string' && Object.hasOwn(LANGUAGES, v);

// Returns the translation, or null if the model output is not usable. Never repairs it.
export function validateTranslation(raw: unknown, source: string, language: Language): string | null {
  const v = (raw as { translation?: unknown } | null)?.translation;
  if (typeof v !== 'string') return null;
  const text = v.trim();
  if (!text || text.length > 9000 || text === source.trim()) return null;
  if (language === 'ar') {
    // Terms may stay in Latin script, but most letters must be Arabic.
    const letters = text.match(/\p{L}/gu)?.length ?? 0;
    const arabic = text.match(/\p{Script=Arabic}/gu)?.length ?? 0;
    if (arabic * 2 < letters) return null;
  }
  return text;
}
