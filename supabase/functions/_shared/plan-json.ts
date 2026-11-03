// Pull a plan object out of a model reply. Reasoning models sometimes wrap the
// JSON in a fence, or send duration_minutes as a string.

export function parseModelPlan(content: unknown): unknown | null {
  if (content && typeof content === 'object') return normalize(content);
  if (typeof content !== 'string') return null;
  const trimmed = content.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  const direct = tryParse(trimmed);
  if (direct) return normalize(direct);
  const start = trimmed.indexOf('{');
  const end = trimmed.lastIndexOf('}');
  if (start >= 0 && end > start) {
    const sliced = tryParse(trimmed.slice(start, end + 1));
    if (sliced) return normalize(sliced);
  }
  return null;
}

function tryParse(text: string): unknown | null {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function normalize(raw: unknown): unknown {
  if (!raw || typeof raw !== 'object' || !Array.isArray((raw as { sessions?: unknown }).sessions)) return raw;
  const sessions = (raw as { sessions: Record<string, unknown>[] }).sessions.map((session) => {
    const dur = session.duration_minutes;
    const number = typeof dur === 'string' && /^\d+$/.test(dur) ? Number(dur) : dur;
    return { ...session, duration_minutes: number };
  });
  return { ...(raw as object), sessions };
}
