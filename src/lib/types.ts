export type Course = { id: string; code: string; name: string };

export type Item = {
  id: string;
  course_id: string;
  type: 'exam' | 'assignment';
  title: string;
  due_at: string;
  done: boolean;
};
