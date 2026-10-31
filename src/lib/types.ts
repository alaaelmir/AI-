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
