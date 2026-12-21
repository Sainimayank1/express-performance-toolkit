import {
  api,
  ApiError,
  setUnauthorizedHandler,
} from "../../dashboard-ui/src/api";
import { toCSV } from "../../dashboard-ui/src/utils/format";
import { mergeLogs } from "../../dashboard-ui/src/utils/logs";
import type { LogEntry } from "../../dashboard-ui/src/api";

const log = (id: number, timestamp: number, path = "/a"): LogEntry => ({
  id,
  method: "GET",
  path,
  statusCode: 200,
  responseTime: 1,
  timestamp,
  bytesSent: 0,
  slow: false,
  cached: false,
});

describe("mergeLogs", () => {
  it("keeps requests that share a millisecond (dedupes by id)", () => {
    const merged = mergeLogs([], [log(1, 1000), log(2, 1000)], 10);
    expect(merged.map((l) => l.id).sort()).toEqual([1, 2]);
  });

  it("drops repeats, sorts newest first and caps the list", () => {
    const base = [log(2, 2000), log(1, 1000)];
    const merged = mergeLogs(base, [log(2, 2000), log(3, 3000)], 2);
    expect(merged.map((l) => l.id)).toEqual([3, 2]);
  });

  it("returns the same array when nothing is new", () => {
    const base = [log(1, 1000)];
    expect(mergeLogs(base, [log(1, 1000)], 10)).toBe(base);
  });

  it("falls back to a composite key for logs without ids", () => {
    const a = { ...log(0, 1000, "/x"), id: undefined };
    const b = { ...log(0, 1000, "/y"), id: undefined };
    expect(mergeLogs([a], [a, b], 10)).toHaveLength(2);
  });
});

describe("toCSV", () => {
  it("quotes cells and escapes embedded quotes", () => {
    expect(toCSV([{ path: '/a"b', n: 1 }])).toBe('"path","n"\n"/a""b","1"');
  });

  it("neutralises values a spreadsheet would run as formulas", () => {
    const csv = toCSV([
      { ua: '=HYPERLINK("x")', ip: "+1", m: "-2", at: "@SUM(1)" },
    ]);
    expect(csv.split("\n")[1]).toBe(
      `"'=HYPERLINK(""x"")","'+1","'-2","'@SUM(1)"`,
    );
  });
});

describe("api()", () => {
  const realFetch = global.fetch;
  afterEach(() => {
    global.fetch = realFetch;
    setUnauthorizedHandler(() => {});
  });
  const respond = (
    status: number,
    body: unknown,
    headers: Record<string, string> = {},
  ) => {
    global.fetch = jest
      .fn()
      .mockResolvedValue(
        new Response(JSON.stringify(body), { status, headers }),
      );
  };

  it("reports a 401 to the sign-in handler and rejects with the status", async () => {
    const onUnauthorized = jest.fn();
    setUnauthorizedHandler(onUnauthorized);
    respond(401, { success: false, message: "Unauthorized" });

    await expect(api("metrics")).rejects.toMatchObject({ status: 401 });
    expect(onUnauthorized).toHaveBeenCalledTimes(1);
  });

  it("does not treat a failed sign-in as an expired session", async () => {
    const onUnauthorized = jest.fn();
    setUnauthorizedHandler(onUnauthorized);
    respond(401, { message: "Invalid credentials" });

    await expect(
      api("login", { method: "POST", body: {} }),
    ).rejects.toBeInstanceOf(ApiError);
    expect(onUnauthorized).not.toHaveBeenCalled();
  });

  it("passes Retry-After through on a lockout", async () => {
    respond(429, { message: "Too many" }, { "Retry-After": "840" });
    await expect(
      api("login", { method: "POST", body: {} }),
    ).rejects.toMatchObject({
      status: 429,
      retryAfter: 840,
    });
  });
});
