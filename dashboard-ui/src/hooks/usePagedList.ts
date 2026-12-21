import { useMemo, useState } from "react";

export type SortDir = "asc" | "desc";
export interface Sort {
  key: string;
  dir: SortDir;
}

export const PAGE_SIZES = [25, 50, 100];

/**
 * Client-side sort and paging for an already filtered list. Every buffer the
 * server sends is capped at 1000 entries, so this stays cheap.
 * - `resetKey`: change it when filters change to go back to page 1.
 * - `sortValue`: reads the value a column sorts by.
 */
export function usePagedList<T>(
  items: T[],
  opts: {
    resetKey?: string;
    defaultSort?: Sort;
    sortValue?: (item: T, key: string) => number | string;
    pageSize?: number;
  } = {},
) {
  const [page, setPage] = useState(1);
  const [pageSize, setPageSizeState] = useState(opts.pageSize ?? 25);
  const [sort, setSort] = useState<Sort | undefined>(opts.defaultSort);
  const [prevKey, setPrevKey] = useState(opts.resetKey);
  if (prevKey !== opts.resetKey) {
    setPrevKey(opts.resetKey);
    setPage(1);
  }

  const { sortValue } = opts;
  const sorted = useMemo(() => {
    if (!sort || !sortValue) return items;
    const factor = sort.dir === "asc" ? 1 : -1;
    return [...items].sort((a, b) => {
      const x = sortValue(a, sort.key);
      const y = sortValue(b, sort.key);
      return (x < y ? -1 : x > y ? 1 : 0) * factor;
    });
  }, [items, sort, sortValue]);

  const total = sorted.length;
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  // Clamp without storing, so shrinking data never leaves an empty page.
  const current = Math.min(page, pageCount);
  const start = (current - 1) * pageSize;

  return {
    pageItems: sorted.slice(start, start + pageSize),
    page: current,
    pageCount,
    pageSize,
    total,
    start,
    sort,
    setPage,
    setPageSize: (n: number) => {
      setPageSizeState(n);
      setPage(1);
    },
    toggleSort: (key: string) =>
      setSort((s) =>
        s?.key === key
          ? { key, dir: s.dir === "desc" ? "asc" : "desc" }
          : { key, dir: "desc" },
      ),
  };
}

export type PagedList<T> = ReturnType<typeof usePagedList<T>>;
