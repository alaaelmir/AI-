// #129: how prepared a student is for one exam (FR-1.9).
//
//   score = 60% x study + 40% x quizzes
//   study   = finished minutes / planned minutes, over the exam's study sessions
//   quizzes = mean of the latest quiz score of each ready lecture in the exam's course;
//             a quiz not taken counts as 0
//
// No score without at least 3 planned sessions and one quiz taken in the course.

export const STUDY_WEIGHT = 0.6;
export const QUIZ_WEIGHT = 0.4;
export const MIN_SESSIONS = 3;

export type ReadinessSession = { exam_id: string; duration_minutes: number; done: boolean };
export type ReadinessLecture = { id: string; course_id: string };
export type ReadinessAttempt = { document_id: string; score: number; total: number; created_at: string };

export type Readiness =
  | { enough: true; score: number; study: number; quizzes: number }
  | { enough: false; missing: string[] };

export function readiness(
  exam: { id: string; course_id: string },
  sessions: ReadinessSession[],
  lectures: ReadinessLecture[],
  attempts: ReadinessAttempt[],
): Readiness {
  const own = sessions.filter((s) => s.exam_id === exam.id);
  const latest = new Map<string, ReadinessAttempt>();
  for (const a of attempts) {
    const seen = latest.get(a.document_id);
    if (!seen || Date.parse(a.created_at) > Date.parse(seen.created_at)) latest.set(a.document_id, a);
  }
  const inCourse = lectures.filter((l) => l.course_id === exam.course_id);

  const missing: string[] = [];
  if (own.length < MIN_SESSIONS) missing.push(`at least ${MIN_SESSIONS} planned study sessions`);
  if (!inCourse.some((l) => latest.has(l.id))) missing.push('a quiz taken on a lecture of this course');
  if (missing.length > 0) return { enough: false, missing };

  const minutes = (list: ReadinessSession[]) => list.reduce((sum, s) => sum + s.duration_minutes, 0);
  const study = minutes(own.filter((s) => s.done)) / minutes(own);
  const quizzes = inCourse.reduce((sum, l) => {
    const a = latest.get(l.id);
    return sum + (a ? a.score / a.total : 0);
  }, 0) / inCourse.length;

  return {
    enough: true,
    score: Math.round((STUDY_WEIGHT * study + QUIZ_WEIGHT * quizzes) * 100),
    study: Math.round(study * 100),
    quizzes: Math.round(quizzes * 100),
  };
}
