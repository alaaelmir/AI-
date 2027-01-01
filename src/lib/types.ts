export type Course = {
  id: string;
  code: string;
  name: string;
  archived: boolean;
  professor: string | null;
  description: string | null;
  semester: string | null;
  syllabus: string | null;
};

export const COURSE_COLUMNS = 'id, code, name, archived, professor, description, semester, syllabus';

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
  grade?: number | null;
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
  'id, course_id, type, title, due_at, done, weight, est_hours, hours_logged, duration_min, topics, grade';

export type QuizQuestion = { question: string; options: string[]; correct_index: number; topic?: string };

export type Doc = {
  id: string;
  course_id: string;
  title: string;
  storage_path: string;
  status: 'PROCESSING' | 'READY' | 'FAILED';
  fail_reason: string | null;
  page_count: number | null;
  kind: 'PDF' | 'AUDIO';
  sampled: boolean; // a long recording: summary and quiz were made from parts of it
  summary: string | null;
  quiz: QuizQuestion[] | null;
  claimed_at: string | null;
  created_at: string;
};

export const DOC_COLUMNS =
  'id, course_id, title, storage_path, status, fail_reason, page_count, summary, quiz, claimed_at, created_at, kind, sampled';

export type TaskStatus = 'TODO' | 'IN_PROGRESS' | 'DONE';

export type Project = {
  id: string;
  owner_id: string;
  title: string;
  deadline: string;
  course_label: string | null;
};

export type Task = {
  id: string;
  project_id: string;
  description: string;
  due_at: string;
  assignee_id: string | null;
  status: TaskStatus;
};

export type Profile = { id: string; name: string; email: string };

export const PROJECT_COLUMNS = 'id, owner_id, title, deadline, course_label';
export const TASK_COLUMNS = 'id, project_id, description, due_at, assignee_id, status';

export type AppNotification = {
  id: string;
  type: 'DEADLINE' | 'TASK_ASSIGNED' | 'DOCUMENT_READY' | 'EXAM_SOON' | 'MISSED_SESSION' | 'BEHIND';
  message: string;
  state: 'UNREAD' | 'READ';
  created_at: string;
};
