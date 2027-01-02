// Every row of a query. The database API returns at most 1000 rows at a time, which a long
// lecture, or all the lectures of a course, can pass.
export const BATCH = 1000;

export async function readAll<T, E>(
  range: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: E | null }>,
): Promise<{ data: T[]; error: E | null }> {
  const rows: T[] = [];
  for (;;) {
    const { data, error } = await range(rows.length, rows.length + BATCH - 1);
    if (error || !data) return { data: rows, error };
    rows.push(...data);
    if (data.length < BATCH) return { data: rows, error: null };
  }
}
