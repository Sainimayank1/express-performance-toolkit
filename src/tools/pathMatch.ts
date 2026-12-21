/**
 * Shared `exclude` matching for the logger, cache and rate limiter.
 * A string matches the path itself or anything under it (`/api` matches
 * `/api`, `/api/users` and `/api?x=1`, but not `/apiv2`); a RegExp is tested.
 */
export function matchesPath(
  url: string,
  patterns: readonly (string | RegExp)[],
): boolean {
  return patterns.some((pattern) => {
    if (pattern instanceof RegExp) {
      pattern.lastIndex = 0; // /g and /y regexes keep state between test() calls
      return pattern.test(url);
    }
    return (
      typeof pattern === "string" &&
      (url === pattern ||
        url.startsWith(pattern + "/") ||
        url.startsWith(pattern + "?"))
    );
  });
}
