// #93: which topics the student misses most, from their quiz answers. Pure, so it is unit tested.
import type { Doc } from './types';

// Fewer answers than this say too little to call a topic weak.
export const MIN_ANSWERS = 3;
export const WEAK_BELOW = 0.6; // share of correct answers

export type Attempt = { document_id: string; answers: unknown; created_at: string };
export type WeakTopic = {
  topic: string;
  correct: number;
  total: number;
  lectures: { id: string; title: string }[]; // those with a missed question, to revise
};

// Only the latest attempt of each lecture counts: retaking a quiz adds no new evidence.
export function weakTopics(docs: Pick<Doc, 'id' | 'title' | 'quiz'>[], attempts: Attempt[]): WeakTopic[] {
  const latest = new Map<string, Attempt>();
  for (const a of attempts) {
    const seen = latest.get(a.document_id);
    if (!seen || Date.parse(a.created_at) > Date.parse(seen.created_at)) latest.set(a.document_id, a);
  }

  const topics = new Map<string, WeakTopic>();
  for (const doc of docs) {
    const answers = latest.get(doc.id)?.answers;
    if (!Array.isArray(answers)) continue;
    (doc.quiz ?? []).forEach((q, i) => {
      const name = q.topic?.replace(/\s+/g, ' ').trim();
      if (!name) return; // quizzes made before topics
      const key = name.toLowerCase();
      const t = topics.get(key) ?? { topic: name, correct: 0, total: 0, lectures: [] };
      topics.set(key, t);
      t.total += 1;
      if (answers[i] === q.correct_index) t.correct += 1;
      else if (!t.lectures.some((l) => l.id === doc.id)) t.lectures.push({ id: doc.id, title: doc.title });
    });
  }

  return [...topics.values()]
    .filter((t) => t.total >= MIN_ANSWERS && t.correct / t.total < WEAK_BELOW)
    .sort((a, b) => a.correct / a.total - b.correct / b.total || b.total - a.total);
}
