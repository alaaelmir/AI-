// Pure validation for a quiz explanation. No Deno/Node APIs (see validate-doc.ts).

// Returns the explanation, or null if the model output is not usable. Never repairs it.
export function validateExplanation(raw: unknown): string | null {
  const v = (raw as { explanation?: unknown } | null)?.explanation;
  if (typeof v !== 'string') return null;
  const text = v.trim();
  return text.length >= 20 && text.length <= 800 ? text : null;
}
