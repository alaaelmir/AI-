// Search and filters of the lecture library.

export type LectureFilter = 'all' | 'recent' | 'course';

export const RECENT_DAYS = 7;

type Lecture = { title: string; course_id: string; created_at: string };
type LectureCourse = { id: string; code: string; name: string };

// Without spaces and separators, so "cs488" finds "CS 488" and "normalforms" finds "Normal-Forms".
const squash = (text: string) => text.replace(/[\s_.-]+/g, '');

// `docs` arrive newest first, and that order is kept within each group.
export function filterLectures<T extends Lecture>(
  docs: T[],
  courses: LectureCourse[],
  { query, filter, courseId, now = Date.now() }: { query: string; filter: LectureFilter; courseId: string | null; now?: number },
): T[] {
  const of = new Map(courses.map((c) => [c.id, `${c.code} ${c.name}`]));
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const found = docs.filter((d) => {
    const text = `${d.title} ${of.get(d.course_id) ?? ''}`.toLowerCase();
    if (!words.every((w) => text.includes(w) || (squash(w) !== '' && squash(text).includes(squash(w))))) return false;
    if (filter === 'recent') return now - new Date(d.created_at).getTime() <= RECENT_DAYS * 86400000;
    if (filter === 'course' && courseId) return d.course_id === courseId;
    return true;
  });
  if (filter !== 'course') return found;
  return [...found].sort((a, b) => (of.get(a.course_id) ?? '').localeCompare(of.get(b.course_id) ?? ''));
}
