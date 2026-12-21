import express from "express";
import request from "supertest";
import { LRUCache, createCacheMiddleware } from "../src/tools/cache";
import { MetricsStore } from "../src/store";

describe("LRUCache", () => {
  let cache: LRUCache<string>;

  beforeEach(() => {
    cache = new LRUCache<string>({ maxSize: 3, ttl: 5000 });
  });

  it("should store and retrieve values", () => {
    cache.set("key1", "value1");
    expect(cache.get("key1")).toBe("value1");
  });

  it("should return null for missing keys", () => {
    expect(cache.get("nonexistent")).toBeNull();
  });

  it("should evict oldest entry when max size is reached", () => {
    cache.set("a", "1");
    cache.set("b", "2");
    cache.set("c", "3");
    cache.set("d", "4"); // should evict 'a'

    expect(cache.get("a")).toBeNull();
    expect(cache.get("b")).toBe("2");
    expect(cache.get("d")).toBe("4");
    expect(cache.size).toBe(3);
  });

  it("should expire entries after TTL", () => {
    const shortCache = new LRUCache<string>({ maxSize: 10, ttl: 50 });
    shortCache.set("key", "value");
    expect(shortCache.get("key")).toBe("value");

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const entry = (shortCache as any).cache.get("key");
    entry.createdAt = Date.now() - 100; // expired
    expect(shortCache.get("key")).toBeNull();
  });

  it("should report correct size", () => {
    expect(cache.size).toBe(0);
    cache.set("a", "1");
    expect(cache.size).toBe(1);
    cache.set("b", "2");
    expect(cache.size).toBe(2);
  });

  it("should delete entries", () => {
    cache.set("key", "value");
    expect(cache.delete("key")).toBe(true);
    expect(cache.get("key")).toBeNull();
  });

  it("should clear all entries", () => {
    cache.set("a", "1");
    cache.set("b", "2");
    cache.clear();
    expect(cache.size).toBe(0);
  });

  it("should update recently used position on get", () => {
    cache.set("a", "1");
    cache.set("b", "2");
    cache.set("c", "3");

    // Access 'a' to make it recently used
    cache.get("a");

    // Adding 'd' should evict 'b' (now oldest), not 'a'
    cache.set("d", "4");
    expect(cache.get("a")).toBe("1");
    expect(cache.get("b")).toBeNull();
  });
});

describe("cache middleware safety", () => {
  let store: MetricsStore;
  beforeEach(() => {
    store = new MetricsStore();
  });
  afterEach(() => store.close());

  function appWith(handler: express.RequestHandler) {
    const cache = createCacheMiddleware({ ttl: 60_000 }, store);
    const app = express();
    app.use(cache);
    app.get("/r", handler);
    return { app, cache };
  }

  it("never caches requests that carry an Authorization header", async () => {
    let calls = 0;
    const { app } = appWith((req, res) => {
      calls++;
      res.send(`data for ${req.headers.authorization}`);
    });

    await request(app).get("/r").set("Authorization", "Bearer alice");
    const res = await request(app).get("/r").set("Authorization", "Bearer bob");
    expect(res.text).toBe("data for Bearer bob");
    expect(res.headers["x-cache"]).toBeUndefined();
    expect(calls).toBe(2);
  });

  it.each([
    ["Set-Cookie", "sid=1"],
    ["Cache-Control", "private"],
    ["Cache-Control", "no-store"],
    ["Cache-Control", "no-cache"],
  ])("does not store responses with %s: %s", async (header, value) => {
    const { app } = appWith((_req, res) => {
      res.set(header, value).send("x");
    });
    await request(app).get("/r");
    const res = await request(app).get("/r");
    expect(res.headers["x-cache"]).toBe("MISS");
  });

  it("does not cache redirects", async () => {
    const { app } = appWith((_req, res) => {
      res.redirect("/elsewhere");
    });
    await request(app).get("/r");
    const res = await request(app).get("/r");
    expect(res.status).toBe(302);
    expect(res.headers["x-cache"]).toBe("MISS");
  });

  it("caches res.json bodies once and replays them", async () => {
    let calls = 0;
    const { app } = appWith((_req, res) => {
      calls++;
      res.json({ ok: true });
    });
    await request(app).get("/r");
    const res = await request(app).get("/r");
    expect(res.headers["x-cache"]).toBe("HIT");
    expect(res.body).toEqual({ ok: true });
    expect(calls).toBe(1);
  });

  it("replays the Content-Type Express chose for the original response", async () => {
    const { app } = appWith((_req, res) => {
      res.send("<p>hi</p>");
    });
    await request(app).get("/r");
    const res = await request(app).get("/r");
    expect(res.headers["x-cache"]).toBe("HIT");
    expect(res.headers["content-type"]).toContain("text/html");
  });

  it("keeps the cache size gauge in sync, and clear()/delete() stay synchronous", async () => {
    const { app, cache } = appWith((_req, res) => {
      res.send("x");
    });
    await request(app).get("/r");
    await new Promise((r) => setImmediate(r));
    expect(store.getMetrics().cacheSize).toBe(1);

    expect(cache.delete("GET:/r")).toBe(true);
    expect(store.getMetrics().cacheSize).toBe(0);

    await request(app).get("/r");
    await new Promise((r) => setImmediate(r));
    expect(cache.clear()).toBeUndefined();
    expect(store.getMetrics().cacheSize).toBe(0);
  });
});
