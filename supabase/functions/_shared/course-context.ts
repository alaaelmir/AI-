// #82: background about the course for the summary and quiz of one lecture. No Deno/Node APIs.
// Everything here is typed by the student or written from their PDFs, so it is untrusted.

export const MAX_NAME_CHARS = 100;
export const MAX_SYLLABUS_CHARS = 1500;
export const MAX_EARLIER_CHARS = 1500;
export const MAX_TOPICS_CHARS = 400;
const MAX_ONE_SUMMARY_CHARS = 500;

export type Course = { name: string | null; syllabus: string | null };
export type Earlier = { title: string; summary: string | null; quiz?: unknown };

// Removes the prompt's wrapper tags, repeating until stable so a tag cannot rebuild itself.
export function stripPromptTags(text: string): string {
  const tag = /<\s*\/?\s*(lecture|course_context)\s*>/gi;
  let out = text;
  for (let prev = ''; prev !== out; ) {
    prev = out;
    out = out.replace(tag, '');
  }
  return out;
}

// One line, at most max characters, without half an emoji at the cut.
function clip(text: string | null | undefined, max: number): string {
  return stripPromptTags(text ?? '').replace(/\s+/g, ' ').trim().slice(0, max).replace(/[\uD800-\uDBFF]$/, '');
}

// Topics of earlier quizzes, so the model names a subject the same way again (#93).
function topicList(earlier: Earlier[]): string {
  const seen = new Map<string, string>();
  for (const { quiz } of earlier) {
    for (const q of Array.isArray(quiz) ? quiz : []) {
      const topic = typeof q?.topic === 'string' ? clip(q.topic, MAX_NAME_CHARS) : '';
      if (topic && !seen.has(topic.toLowerCase())) seen.set(topic.toLowerCase(), topic);
    }
  }
  let list = '';
  for (const topic of seen.values()) {
    const next = list ? `${list}; ${topic}` : topic;
    if (next.length > MAX_TOPICS_CHARS) break;
    list = next;
  }
  return list;
}

// earlier must be newest first: the oldest are the ones left out. '' when there is nothing to say.
export function buildCourseContext(course: Course | null, earlier: Earlier[]): string {
  const parts: string[] = [];
  const name = clip(course?.name, MAX_NAME_CHARS);
  if (name) parts.push(`Course: ${name}`);
  const syllabus = clip(course?.syllabus, MAX_SYLLABUS_CHARS);
  if (syllabus) parts.push(`Syllabus: ${syllabus}`);

  const lines: string[] = [];
  let left = MAX_EARLIER_CHARS;
  for (const lecture of earlier) {
    const line = clip(`- ${clip(lecture.title, MAX_NAME_CHARS)}: ${clip(lecture.summary, MAX_ONE_SUMMARY_CHARS)}`, left);
    // A few leftover characters would say nothing.
    if (line.length < Math.min(left, 20)) break;
    lines.push(line);
    left -= line.length + 1;
    if (left < 20) break;
  }
  if (lines.length > 0) parts.push(`Earlier lectures of this course:\n${lines.join('\n')}`);
  const topics = topicList(earlier);
  if (topics) parts.push(`Topics used so far: ${topics}`);
  return parts.join('\n');
}
