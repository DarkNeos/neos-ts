import assert from "node:assert/strict";
import test from "node:test";

import { cachedBinary } from "../../src/infra/resourceCache.ts";

for (const [changed, field] of Object.entries({
  total: "length",
  ETag: "etag",
  "Last-Modified": "last_modified",
})) {
  test(`discards ranges with a changed ${changed} and retries from byte zero`, async (t) => {
    const calls: string[] = [];
    let stable = false;
    t.mock.method(
      globalThis,
      "fetch",
      async (_url: string, init: RequestInit) => {
        assert.equal(init.cache, "no-store");
        const range = new Headers(init.headers).get("Range")!;
        calls.push(range);
        const first = range === "bytes=0-4999999";
        const old = first && !stable;
        const total = old && changed === "total" ? 9 : 8;
        return new Response(first ? (old ? "old!" : "new!") : "data", {
          status: 206,
          headers: {
            "Content-Range": `bytes ${first ? "0-3" : "4-7"}/${total}`,
            ETag: old && changed === "ETag" ? '"old"' : '"new"',
            "Last-Modified":
              old && changed === "Last-Modified"
                ? "Sun, 01 Nov 2026 00:00:00 GMT"
                : "Mon, 02 Nov 2026 00:00:00 GMT",
          },
        });
      },
    );
    const progress: number[] = [];
    const load = () =>
      cachedBinary("https://example.test/cards.cdb", {
        database: "prerelease",
        progress: (value) => progress.push(value),
      });
    await assert.rejects(load(), {
      message: /下载期间资源已更新/,
      kind: `cdb_prerelease_${field}`,
    });
    assert.ok(!progress.includes(1));
    stable = true;
    assert.equal(new TextDecoder().decode(await load()), "new!data");
    assert.equal(progress.at(-1), 1);
    assert.deepEqual(calls, [
      "bytes=0-4999999",
      changed === "total" ? "bytes=4-8" : "bytes=4-7",
      "bytes=0-4999999",
      "bytes=4-7",
    ]);
  });
}

const releaseUrl = "https://example.test/cards.cdb?locale=cn&retry=existing";

test("release uses one plain GET and validates before reporting completion", async (t) => {
  const calls: string[] = [];
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    calls.push(url);
    assert.equal(init.method ?? "GET", "GET");
    assert.equal(init.cache, "no-store");
    assert.equal(new Headers(init.headers).has("range"), false);
    return new Response("complete");
  });
  const progress: number[] = [];
  const bytes = await cachedBinary(releaseUrl, {
    database: "release",
    progress: (value) => progress.push(value),
    validate: (data, source) => {
      assert.equal(source, "recovery");
      assert.equal(new TextDecoder().decode(data), "complete");
      assert.ok(!progress.includes(1));
    },
  });
  assert.equal(bytes.byteLength, 8);
  assert.deepEqual(calls, [releaseUrl]);
  assert.equal(progress.at(-1), 1);
});

for (const failure of ["206", "content-range", "empty", "invalid", "cancel"]) {
  test(`rejects a failed release GET (${failure}) without another attempt`, async (t) => {
    const controller = new AbortController();
    const progress: number[] = [];
    let full = 0;
    t.mock.method(
      globalThis,
      "fetch",
      async (_url: string, init: RequestInit) => {
        const range = new Headers(init.headers).get("Range");
        assert.equal(range, null);
        full++;
        if (failure === "cancel") {
          controller.abort();
          assert.ok(init.signal?.aborted);
          throw new Error("cancelled");
        }
        return new Response(failure === "empty" ? "" : "data", {
          status: failure === "206" ? 206 : 200,
          headers:
            failure === "content-range"
              ? { "Content-Range": "bytes 0-3/8" }
              : {},
        });
      },
    );
    await assert.rejects(
      cachedBinary(releaseUrl, {
        database: "release",
        signal: controller.signal,
        progress: (value) => progress.push(value),
        validate: async () => {
          if (failure === "invalid") throw new Error("invalid");
        },
      }),
      failure === "cancel"
        ? /取消/
        : failure === "invalid"
        ? /invalid/
        : /不完整|为空/,
    );
    assert.equal(full, 1);
    assert.ok(!progress.includes(1));
  });
}
