import { useEffect, useState } from "react";

export const PAGES = [
  "overview",
  "routes",
  "logs",
  "traffic",
  "resources",
  "insights",
] as const;
export type Page = (typeof PAGES)[number];

const read = (): Page => {
  const p = window.location.hash.replace(/^#\/?/, "") as Page;
  return PAGES.includes(p) ? p : "overview";
};

/** The current page from the URL hash (#/routes), so links and reloads work. */
export function useHashRoute(): Page {
  const [page, setPage] = useState(read);
  useEffect(() => {
    const onHash = () => setPage(read());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);
  return page;
}
