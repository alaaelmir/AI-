import type { Profile, Task } from './types';

// FR-4.5: DONE tasks / total tasks, 0% when there are none.
export function progress(tasks: Pick<Task, 'status'>[]): { done: number; total: number; pct: number } {
  const done = tasks.filter((t) => t.status === 'DONE').length;
  return { done, total: tasks.length, pct: tasks.length === 0 ? 0 : Math.round((done / tasks.length) * 100) };
}

// FR-4.2: tasks need at least two members.
export const MIN_MEMBERS_FOR_TASKS = 2;
export const canCreateTasks = (memberCount: number): boolean => memberCount >= MIN_MEMBERS_FOR_TASKS;

export function displayName(p: Pick<Profile, 'name' | 'email'> | undefined): string {
  if (!p) return 'Unknown';
  return p.name.trim() || p.email;
}

// Postgres error messages raised by add_project_member (migration 0005).
export function memberError(message: string): string {
  if (message.includes('UserNotFound')) return 'No registered user has that email.';
  if (message.includes('NotOwner')) return 'Only the project owner can add members.';
  return message;
}
