import type { Course, Item } from './types';

// Upcoming shows open items on active courses, soonest due date first.
// Done items stay on the course page. Archived courses stay hidden.
export function openUpcoming(items: Item[], courses: Course[]): Item[] {
  const live = new Set(courses.filter((c) => !c.archived).map((c) => c.id));
  return items
    .filter((i) => !i.done && live.has(i.course_id))
    .sort((a, b) => a.due_at.localeCompare(b.due_at));
}
