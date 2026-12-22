/**
 * Reads every row of a list that the backend returns in capped pages.
 * A single request silently stops at the cap, so lists that keep growing must be read in pages.
 */
export async function fetchAllPages<T>(
  fetchPage: (from: number, to: number) => Promise<T[]>,
  pageSize = 500,
): Promise<T[]> {
  const all: T[] = [];
  for (;;) {
    const rows = await fetchPage(all.length, all.length + pageSize - 1);
    all.push(...rows);
    if (rows.length === 0 || rows.length < pageSize) return all;
  }
}
