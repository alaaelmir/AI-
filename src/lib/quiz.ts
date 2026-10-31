import type { QuizQuestion } from './types';

// answers[i] is the chosen option index for question i, or null if unanswered.
export function scoreQuiz(quiz: QuizQuestion[], answers: (number | null)[]): number {
  return quiz.reduce((n, q, i) => n + (answers[i] === q.correct_index ? 1 : 0), 0);
}

// Mirrors supabase/functions/_shared/validate-doc.ts so the app shows the same state
// the function would accept: PROCESSING with no live run is dead, not "still working".
const STALE_AFTER_MS = 5 * 60_000;

export function isStale(status: string, claimedAt: string | null, createdAt: string, now = new Date()): boolean {
  return status === 'PROCESSING' && now.getTime() - Date.parse(claimedAt ?? createdAt) > STALE_AFTER_MS;
}

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

export function validateUpload(name: string, mime: string | undefined, size: number | undefined): string | null {
  const isPdf = mime === 'application/pdf' || name.toLowerCase().endsWith('.pdf');
  if (!isPdf) return 'Only PDF files are accepted.';
  if (size !== undefined && size > MAX_UPLOAD_BYTES) return 'The PDF is larger than 10 MB.';
  if (size === 0) return 'The file is empty.';
  return null;
}
