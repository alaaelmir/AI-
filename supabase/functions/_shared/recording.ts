// Pure helpers for voice recordings (ADR 0013). No Deno/Node APIs, like validate-doc.ts.

export const MAX_SECONDS = 30 * 60;
// A recorder stopped at 30 minutes can run a little over.
const SLACK_SECONDS = 60;
export const PART_CHARS = 3_000;

// Cuts a transcript into parts stored like PDF pages, at a sentence end where there is one,
// else at a space, so search and page numbers keep working.
export function splitTranscript(text: string, size = PART_CHARS): string[] {
  let rest = text.replace(/\s+/g, ' ').trim();
  const parts: string[] = [];
  while (rest.length > size) {
    const head = rest.slice(0, size + 1);
    const sentence = Math.max(head.lastIndexOf('. '), head.lastIndexOf('? '), head.lastIndexOf('! '));
    const space = head.lastIndexOf(' ');
    const cut = sentence >= size / 2 ? sentence + 1 : space > 0 ? space : size;
    parts.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (rest) parts.push(rest);
  return parts;
}

// At most `max` characters, the same share from the start of every part, so the end of a long
// recording is represented and not just its first minutes.
export function sampleParts(parts: string[], max: number): { text: string; sampled: boolean } {
  const all = parts.join('\n');
  if (all.length <= max) return { text: all, sampled: false };
  const share = Math.max(0, Math.floor(max / parts.length) - 1);
  return { text: parts.map((p) => p.slice(0, share)).join('\n'), sampled: true };
}

// Reads Groq's verbose_json answer. The error is shown to the student.
export function readTranscript(raw: unknown): { text: string } | { error: string } {
  const r = raw as { text?: unknown; duration?: unknown } | null;
  if (typeof r?.text !== 'string') return { error: 'The recording could not be transcribed. Try again.' };
  if (typeof r.duration === 'number' && r.duration > MAX_SECONDS + SLACK_SECONDS) {
    return { error: 'Recordings can be up to 30 minutes.' };
  }
  return { text: r.text };
}
