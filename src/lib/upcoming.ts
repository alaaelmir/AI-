import type { Course, Item } from './types';

// Upcoming shows open items on active courses, soonest due date first.
// Done items stay on the course page. Archived courses stay hidden.
export function openUpcoming(items: Item[], courses: Course[]): Item[] {
  const live = new Set(courses.filter((c) => !c.archived).map((c) => c.id));
  return items
    .filter((i) => !i.done && live.has(i.course_id))
    .sort((a, b) => a.due_at.localeCompare(b.due_at));
}

// A missing field means "all".
export type UpcomingFilter = {
  type?: 'all' | Item['type'];
  courseId?: 'all' | string;
  status?: 'all' | 'upcoming' | 'overdue';
};

const DAY_MS = 86_400_000;

// Narrows the already loaded list; filters combine with AND and the order is kept.
// "Overdue" follows the OVERDUE label on the Upcoming screen: daysLeft() below zero, which is a
// full day past due. Written out here because lib files cannot import each other at runtime.
export function filterUpcoming(items: Item[], filter: UpcomingFilter = {}, now = new Date()): Item[] {
  const { type = 'all', courseId = 'all', status = 'all' } = filter;
  return items.filter((i) =>
    (type === 'all' || i.type === type)
    && (courseId === 'all' || i.course_id === courseId)
    && (status === 'all' || (!i.done && (Date.parse(i.due_at) <= now.getTime() - DAY_MS) === (status === 'overdue'))));
}

export type UpcomingSection = { title: 'Overdue' | 'This week' | 'Later'; items: Item[] };

// Overdue as in filterUpcoming; "This week" is what daysLeft() shows as 0 to 7 days.
// The order inside a section is kept, and empty sections are left out.
export function groupUpcoming(items: Item[], now = new Date()): UpcomingSection[] {
  const sections: UpcomingSection[] = [
    { title: 'Overdue', items: [] },
    { title: 'This week', items: [] },
    { title: 'Later', items: [] },
  ];
  for (const i of items) {
    const left = Date.parse(i.due_at) - now.getTime();
    sections[left <= -DAY_MS ? 0 : left <= 7 * DAY_MS ? 1 : 2].items.push(i);
  }
  return sections.filter((s) => s.items.length > 0);
}
