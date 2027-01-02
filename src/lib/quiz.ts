import { fileType } from './file-types.ts';
import type { QuizQuestion } from './types';

// answers[i] is the chosen option index for question i, or null if unanswered.
export function scoreQuiz(quiz: QuizQuestion[], answers: (number | null)[]): number {
  return quiz.reduce((n, q, i) => n + (answers[i] === q.correct_index ? 1 : 0), 0);
}

// The topics with a missed question among these, worst first. Older quizzes have no topics.
export function missedTopics(quiz: QuizQuestion[], answers: (number | null)[], questions: number[]) {
  const topics = new Map<string, { topic: string; missed: number; total: number }>();
  for (const i of questions) {
    const topic = quiz[i].topic?.replace(/\s+/g, ' ').trim();
    if (!topic) continue;
    const t = topics.get(topic.toLowerCase()) ?? { topic, missed: 0, total: 0 };
    topics.set(topic.toLowerCase(), t);
    t.total += 1;
    if (answers[i] !== quiz[i].correct_index) t.missed += 1;
  }
  return [...topics.values()].filter((t) => t.missed > 0).sort((a, b) => b.missed / b.total - a.missed / a.total);
}

export function performanceMessage(percent: number): string {
  if (percent === 100) return 'Everything right. Well done!';
  if (percent >= 80) return 'Great work. You know this lecture well.';
  if (percent >= 50) return 'Good progress. Review the questions you missed.';
  return 'Keep going. Read the summary again, then retry.';
}

// Mirrors supabase/functions/_shared/validate-doc.ts so the app shows the same state
// the function would accept: PROCESSING with no live run is dead, not "still working".
const STALE_AFTER_MS = 5 * 60_000;

export function isStale(status: string, claimedAt: string | null, createdAt: string, now = new Date()): boolean {
  return status === 'PROCESSING' && now.getTime() - Date.parse(claimedAt ?? createdAt) > STALE_AFTER_MS;
}

// No page limit, only a size limit. The process-document secret MAX_UPLOAD_MB must match.
export const MAX_UPLOAD_MB = Number(process.env.EXPO_PUBLIC_MAX_UPLOAD_MB) || 25;
export const MAX_UPLOAD_BYTES = MAX_UPLOAD_MB * 1024 * 1024;
export const TOO_LARGE = `The file is larger than ${MAX_UPLOAD_MB} MB.`;

export function validateUpload(name: string, mime: string | undefined, size: number | undefined): string | null {
  if (!fileType(name, mime)) return 'Only PDF, Word, PowerPoint, TXT and Markdown files are accepted.';
  if (size !== undefined && size > MAX_UPLOAD_BYTES) return TOO_LARGE;
  if (size === 0) return 'The file is empty.';
  return null;
}
