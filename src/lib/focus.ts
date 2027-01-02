// #115: Focus timer maths. Time is always computed from wall-clock timestamps, never counted in
// ticks, so a background tab or a closed screen cannot make it drift. Used by rooms too (#123).

export type Config = { focusMin: number; breakMin: number; rounds: number };
export type Run = { config: Config; startedAt: number; pausedAt: number | null; pausedMs: number; objective: string; skippedMs?: number; itemId?: string };
export type State = { phase: 'focus' | 'break' | 'done'; round: number; remainingMs: number; focusedMs: number };

const MIN_MS = 60_000;

export function validConfig({ focusMin, breakMin, rounds }: Config): boolean {
  const within = (n: number, low: number, high: number) => Number.isInteger(n) && n >= low && n <= high;
  return within(focusMin, 1, 180) && within(breakMin, 0, 60) && within(rounds, 1, 12);
}

export const elapsedMs = (run: Run, now: number): number =>
  Math.max(0, (run.pausedAt ?? now) - run.startedAt - run.pausedMs);

export const pause = (run: Run, now: number): Run => (run.pausedAt === null ? { ...run, pausedAt: now } : run);

export const resume = (run: Run, now: number): Run =>
  run.pausedAt === null ? run : { ...run, pausedAt: null, pausedMs: run.pausedMs + Math.max(0, now - run.pausedAt) };

// focus, break, focus, ... ending with the last focus.
export function stateAt({ focusMin, breakMin, rounds }: Config, elapsed: number): State {
  const focus = focusMin * MIN_MS;
  const cycle = focus + breakMin * MIN_MS;
  if (elapsed >= cycle * (rounds - 1) + focus) return { phase: 'done', round: rounds, remainingMs: 0, focusedMs: focus * rounds };
  const done = Math.floor(elapsed / cycle);
  const into = elapsed - done * cycle;
  return into < focus
    ? { phase: 'focus', round: done + 1, remainingMs: focus - into, focusedMs: done * focus + into }
    : { phase: 'break', round: done + 1, remainingMs: cycle - into, focusedMs: (done + 1) * focus };
}

export function formatClock(ms: number): string {
  const seconds = Math.ceil(ms / 1000);
  const two = (n: number) => String(n).padStart(2, '0');
  return `${two(Math.floor(seconds / 60))}:${two(seconds % 60)}`;
}

export function focusStats(logs: { started_at: string; focus_minutes: number }[], now: Date) {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7));
  const since = (from: Date) => logs.filter((l) => Date.parse(l.started_at) >= from.getTime());
  const sum = (list: { focus_minutes: number }[]) => list.reduce((n, l) => n + l.focus_minutes, 0);
  const week = since(monday);
  return { todayMinutes: sum(since(today)), weekMinutes: sum(week), weekSessions: week.length };
}

// Ends the current phase now. Focus time that was skipped is remembered, so it is never saved as studied.
export function skip(run: Run, now: number): Run {
  const state = stateAt(run.config, elapsedMs(run, now));
  if (state.phase === 'done') return run;
  return {
    ...run,
    pausedMs: run.pausedMs - state.remainingMs,
    skippedMs: (run.skippedMs ?? 0) + (state.phase === 'focus' ? state.remainingMs : 0),
  };
}

export const focusedMs = (run: Run, now: number): number =>
  stateAt(run.config, elapsedMs(run, now)).focusedMs - (run.skippedMs ?? 0);
