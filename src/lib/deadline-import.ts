// #92: which proposed deadlines are already saved. Pure, so it is unit tested.
import type { Item } from './types';

export type Draft = { type: Item['type']; title: string; date: string };
export type Conflict = 'duplicate' | 'same-date' | null;

const name = (title: string) => title.replace(/\s+/g, ' ').trim().toLowerCase();
const localDay = (due: string) => {
  const d = new Date(due);
  const two = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
};

// existing holds the saved items of one course. A duplicate is not added; same-date is only a warning.
export function checkDrafts(drafts: Draft[], existing: Pick<Item, 'type' | 'title' | 'due_at'>[]): Conflict[] {
  const saved = new Set(existing.map((i) => `${i.type} ${name(i.title)}`));
  const days = new Set(existing.map((i) => `${i.type} ${localDay(i.due_at)}`));
  const seen = new Set<string>();
  return drafts.map((d) => {
    const repeat = `${d.type} ${d.date.trim()} ${name(d.title)}`;
    if (saved.has(`${d.type} ${name(d.title)}`) || seen.has(repeat)) return 'duplicate';
    seen.add(repeat);
    return days.has(`${d.type} ${d.date.trim()}`) ? 'same-date' : null;
  });
}
