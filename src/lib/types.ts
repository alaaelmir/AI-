export type Course = { id: string; code: string; name: string; archived: boolean };

export type Item = {
  id: string;
  course_id: string;
  type: 'exam' | 'assignment';
  title: string;
  due_at: string;
  done: boolean;
  weight: number | null;
  est_hours: number | null;
  hours_logged: number;
  duration_min: number | null;
  topics: string | null;
};

export type StudySession = {
  id: string;
  exam_id: string;
  topic: string;
  starts_at: string;
  duration_minutes: number;
  done: boolean;
};

export const ITEM_COLUMNS =
  'id, course_id, type, title, due_at, done, weight, est_hours, hours_logged, duration_min, topics';

export type QuizQuestion = { question: string; options: string[]; correct_index: number };

export type Doc = {
  id: string;
  course_id: string;
  title: string;
  storage_path: string;
  status: 'PROCESSING' | 'READY' | 'FAILED';
  fail_reason: string | null;
  page_count: number | null;
  summary: string | null;
  quiz: QuizQuestion[] | null;
  claimed_at: string | null;
  created_at: string;
};

export const DOC_COLUMNS =
  'id, course_id, title, storage_path, status, fail_reason, page_count, summary, quiz, claimed_at, created_at';
