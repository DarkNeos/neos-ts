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
