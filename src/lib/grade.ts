// What is still needed on the remaining weighted work to reach a target course grade.
// Weights do not have to add up to 100: the target is a percentage of the weights that exist.

export type GradedItem = { weight: number | null; grade?: number | null };

export type GradeNeed =
  | { kind: 'empty' }
  | { kind: 'met'; current: number }
  | { kind: 'needed'; current: number; needed: number }
  | { kind: 'impossible'; current: number; needed: number };

export function gradeNeed(items: GradedItem[], target: number): GradeNeed {
  const weighted = items.filter((i) => i.weight != null && i.weight > 0);
  const total = weighted.reduce((n, i) => n + (i.weight ?? 0), 0);
  if (total <= 0 || !Number.isFinite(target)) return { kind: 'empty' };
  const graded = weighted.filter((i) => i.grade != null);
  const earned = graded.reduce((n, i) => n + (i.weight ?? 0) * (i.grade ?? 0) / 100, 0);
  const used = graded.reduce((n, i) => n + (i.weight ?? 0), 0);
  const current = earned / used * 100;
  const remaining = total - used;
  const want = total * target / 100;
  if (remaining <= 0) {
    return current + 0.0001 >= target ? { kind: 'met', current } : { kind: 'impossible', current, needed: 100 };
  }
  const needed = (want - earned) / remaining * 100;
  const shown = Number.isFinite(current) ? current : 0;
  if (needed <= 0) return { kind: 'met', current: shown };
  if (needed > 100) return { kind: 'impossible', current: shown, needed };
  return { kind: 'needed', current: shown, needed };
}
