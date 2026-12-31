// Study sessions and deadlines as an iCalendar file (#128, RFC 5545).
import type { Course, Item, StudySession, Task } from './types';

export type CalendarEvent = {
  uid: string;
  title: string;
  start: string; // ISO timestamp
  // A session has a length and a fixed moment in time; without one the event is an all-day deadline.
  durationMinutes?: number;
};

// What is still to do: unfinished sessions and open exams/assignments of active courses, plus the
// student's open group tasks (the caller passes only their own).
export function calendarEvents(
  items: Item[],
  courses: Course[],
  sessions: StudySession[],
  tasks: Pick<Task, 'id' | 'description' | 'due_at' | 'status'>[],
): CalendarEvent[] {
  const codes = new Map(courses.filter((c) => !c.archived).map((c) => [c.id, c.code]));
  const live = new Map(items.filter((i) => codes.has(i.course_id)).map((i) => [i.id, i]));
  return [
    ...sessions.filter((s) => !s.done && live.has(s.exam_id)).map((s) => ({
      uid: `session-${s.id}`,
      title: `Study: ${s.topic} (${codes.get(live.get(s.exam_id)!.course_id)})`,
      start: s.starts_at,
      durationMinutes: s.duration_minutes,
    })),
    ...[...live.values()].filter((i) => !i.done).map((i) => ({
      uid: `item-${i.id}`,
      title: `${i.type === 'exam' ? 'Exam' : 'Due'}: ${i.title} (${codes.get(i.course_id)})`,
      start: i.due_at,
    })),
    ...tasks.filter((t) => t.status !== 'DONE').map((t) => ({
      uid: `task-${t.id}`, title: `Task due: ${t.description}`, start: t.due_at,
    })),
  ];
}

const pad = (n: number) => String(n).padStart(2, '0');

// UTC with a trailing Z, so every calendar converts to its own time zone.
const utcStamp = (d: Date) => d.toISOString().replace(/[-:]|\.\d{3}/g, '');

// Deadlines are entered as a date and stored as 23:59 local, so read the local date back.
// Converting through UTC would move them to the next or previous day.
const localDate = (d: Date) => `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`;

const escapeText = (s: string) => s.replace(/[\\;,]/g, '\\$&').replace(/\r\n|\r|\n/g, '\\n');

// Lines are limited to 75 bytes; longer ones continue on the next line after a space.
function fold(line: string): string {
  const encoder = new TextEncoder();
  let out = '';
  let size = 0;
  for (const char of line) {
    const bytes = encoder.encode(char).length;
    if (size + bytes > 75) {
      out += '\r\n ';
      size = 1;
    }
    out += char;
    size += bytes;
  }
  return out;
}

export function buildCalendar(events: CalendarEvent[], now = new Date()): string {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//StudyCompanion//EN', 'CALSCALE:GREGORIAN'];
  for (const e of events) {
    const start = new Date(e.start);
    lines.push('BEGIN:VEVENT', `UID:${e.uid}@studycompanion`, `DTSTAMP:${utcStamp(now)}`);
    if (e.durationMinutes === undefined) {
      lines.push(`DTSTART;VALUE=DATE:${localDate(start)}`);
    } else {
      lines.push(`DTSTART:${utcStamp(start)}`,
        `DTEND:${utcStamp(new Date(start.getTime() + e.durationMinutes * 60_000))}`);
    }
    lines.push(`SUMMARY:${escapeText(e.title)}`, 'END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.map(fold).join('\r\n') + '\r\n';
}
