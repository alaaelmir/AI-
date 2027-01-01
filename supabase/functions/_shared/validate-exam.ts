// Pure validation for mock exams. No Deno/Node APIs (see validate-doc.ts).

export const MIN_QUESTIONS = 6;
export const MAX_QUESTIONS = 8;
export const MAX_EXAM_RUNS_PER_DAY = 5;

export type ExamKind = 'mcq' | 'true_false' | 'short';
export type ExamQuestion = {
  kind: ExamKind;
  prompt: string;
  choices: string[];
  answer: string;
  explanation: string;
};
export type ExamResult = { ok: true; value: ExamQuestion[] } | { ok: false; error: string };
export type ShortGrade = { position: number; correct: boolean; feedback: string };
export type GradeResult = { ok: true; value: ShortGrade[] } | { ok: false; error: string };

const text = (v: unknown, max: number): string | null =>
  typeof v === 'string' && v.trim() !== '' && v.trim().length <= max ? v.trim() : null;

const KINDS = new Set(['mcq', 'true_false', 'short']);

// Rejects the whole exam on the first violation. Never repairs model output.
export function validateExam(raw: unknown): ExamResult {
  const questions = (raw as { questions?: unknown } | null)?.questions;
  if (!Array.isArray(questions) || questions.length < MIN_QUESTIONS || questions.length > MAX_QUESTIONS) {
    return { ok: false, error: 'question count' };
  }
  const value: ExamQuestion[] = [];
  const seen = new Set<string>();
  const kinds = new Set<string>();
  for (const q of questions as Record<string, unknown>[]) {
    const kind = typeof q?.kind === 'string' ? q.kind : '';
    const prompt = text(q?.prompt, 300);
    const answer = text(q?.answer, 400);
    const explanation = text(q?.explanation, 400);
    if (!KINDS.has(kind) || prompt === null || answer === null || explanation === null) return { ok: false, error: 'bad question' };
    if (seen.has(prompt.toLowerCase())) return { ok: false, error: 'duplicate question' };
    seen.add(prompt.toLowerCase());
    kinds.add(kind);

    let choices: string[] = [];
    if (kind === 'short') {
      if (q.choices != null && !(Array.isArray(q.choices) && q.choices.length === 0)) return { ok: false, error: 'short choices' };
    } else {
      if (!Array.isArray(q.choices)) return { ok: false, error: 'choices' };
      choices = [];
      for (const c of q.choices) {
        const choice = text(c, 120);
        if (choice === null) return { ok: false, error: 'bad choice' };
        choices.push(choice);
      }
      const unique = new Set(choices.map((c) => c.toLowerCase()));
      if (unique.size !== choices.length) return { ok: false, error: 'duplicate choice' };
      if (kind === 'mcq' && choices.length !== 4) return { ok: false, error: 'mcq choices' };
      if (kind === 'true_false' && (choices.length !== 2 || choices[0] !== 'True' || choices[1] !== 'False')) {
        return { ok: false, error: 'true false choices' };
      }
      if (!choices.includes(answer)) return { ok: false, error: 'answer not a choice' };
    }
    value.push({ kind: kind as ExamKind, prompt, choices, answer, explanation });
  }
  if (!kinds.has('mcq') || !kinds.has('true_false') || !kinds.has('short')) return { ok: false, error: 'missing kind' };
  return { ok: true, value };
}

// Short-answer grades must cover every short question once. Never repairs.
export function validateShortGrades(raw: unknown, positions: number[]): GradeResult {
  const grades = (raw as { grades?: unknown } | null)?.grades;
  if (!Array.isArray(grades) || grades.length !== positions.length) return { ok: false, error: 'grade count' };
  const want = new Set(positions);
  const value: ShortGrade[] = [];
  for (const g of grades as Record<string, unknown>[]) {
    const position = g?.position;
    const feedback = text(g?.feedback, 400);
    if (typeof position !== 'number' || !Number.isInteger(position) || !want.has(position)) return { ok: false, error: 'bad grade' };
    if (typeof g?.correct !== 'boolean' || feedback === null) return { ok: false, error: 'bad grade' };
    want.delete(position);
    value.push({ position, correct: g.correct, feedback });
  }
  if (want.size) return { ok: false, error: 'missing grade' };
  return { ok: true, value };
}

export function gradeChoice(answer: string, given: string): boolean {
  return answer.trim().toLowerCase() === given.trim().toLowerCase();
}
