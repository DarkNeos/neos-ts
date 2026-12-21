import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { gzipSync } from "node:zlib";
import test from "node:test";

import { downloadSnapshot } from "../../src/infra/compressedDatabase.ts";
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

function conflictingRanges(range: string) {
  const first = range === "bytes=0-4999999";
  return new Response(first ? "old!" : "data", {
    status: 206,
    headers: {
      "Content-Range": `bytes ${first ? "0-3" : "4-7"}/8`,
      ETag: first ? '"v1"' : '"v2"',
    },
  });
}

test("each release conflict starts one fresh GET with the original query", async (t) => {
  const urls: string[] = [];
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    assert.equal(init.cache, "no-store");
    const range = new Headers(init.headers).get("Range");
    if (range) {
      assert.equal(url, releaseUrl);
      return conflictingRanges(range);
    }
    urls.push(url);
    const fresh = new URL(url);
    const retries = fresh.searchParams.getAll("retry");
    assert.equal(retries.length, 2);
    assert.equal(retries[0], "existing");
    assert.ok(retries[1]);
    assert.equal(fresh.href, `${releaseUrl}&retry=${retries[1]}`);
    return new Response("new!data");
  });
  for (let attempt = 0; attempt < 2; attempt++) {
    const progress: number[] = [];
    const bytes = await cachedBinary(releaseUrl, {
      database: "release",
      progress: (value) => progress.push(value),
      validate: async (data, source) => {
        assert.equal(source, "recovery");
        assert.equal(new TextDecoder().decode(data), "new!data");
        assert.ok(!progress.includes(1));
      },
    });
    assert.equal(new TextDecoder().decode(bytes), "new!data");
    assert.equal(progress.at(-1), 1);
  }
  assert.equal(urls.length, 2);
  assert.notEqual(urls[0], urls[1]);
});

for (const failure of ["206", "content-range", "empty", "invalid", "cancel"]) {
  test(`rejects a failed replacement (${failure}) without another attempt`, async (t) => {
    const controller = new AbortController();
    const progress: number[] = [];
    let full = 0;
    t.mock.method(
      globalThis,
      "fetch",
      async (_url: string, init: RequestInit) => {
        const range = new Headers(init.headers).get("Range");
        if (range) return conflictingRanges(range);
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
      failure === "cancel" ? /取消/ : { kind: "cdb_release_etag" },
    );
    assert.equal(full, 1);
    assert.ok(!progress.includes(1));
  });
}

test("keeps the version error when a release caller cannot validate a replacement", async (t) => {
  const requests: (string | null)[] = [];
  t.mock.method(
    globalThis,
    "fetch",
    async (_url: string, init: RequestInit) => {
      const range = new Headers(init.headers).get("Range");
      requests.push(range);
      return range
        ? conflictingRanges(range)
        : new Response("<html>maintenance</html>");
    },
  );
  await assert.rejects(cachedBinary(releaseUrl, { database: "release" }), {
    kind: "cdb_release_etag",
  });
  assert.deepEqual(requests, ["bytes=0-4999999", "bytes=4-7"]);
});

for (const scenario of [
  "match",
  "changed",
  "missing",
  "corrupt",
  "cancel",
  "invalid",
  "both invalid",
  "cancel validation",
  "wasm",
  "pre-aborted",
]) {
  test(`release snapshot: ${scenario}`, async (t) => {
    const compressed = gzipSync("database");
    const snapshot = {
      url: releaseUrl,
      fileName: "/assets/cards.bin",
      etag: '"current"',
      size: 8,
      hash: createHash("sha256").update(compressed).digest("hex"),
    };
    const calls: string[] = [];
    const controller = new AbortController();
    t.mock.method(
      globalThis,
      "fetch",
      async (url: string, init: RequestInit) => {
        calls.push(
          init.method ?? new Headers(init.headers).get("range") ?? url,
        );
        if (init.method === "HEAD") {
          if (scenario === "cancel") controller.abort();
          return new Response(null, {
            headers: { ETag: scenario === "changed" ? '"new"' : snapshot.etag },
          });
        }
        if (url === snapshot.fileName) {
          if (scenario === "missing")
            return new Response(null, { status: 404 });
          return new Response(
            scenario === "corrupt" ? gzipSync("other-db") : compressed,
          );
        }
        return new Response("fallback");
      },
    );
    if (scenario === "pre-aborted") {
      controller.abort();
      await assert.rejects(downloadSnapshot(snapshot, controller.signal), {
        name: "AbortError",
      });
      assert.deepEqual(calls, []);
      return;
    }
    const validationReady =
      scenario === "wasm"
        ? Promise.reject(Error("WASM unavailable"))
        : undefined;
    // The application observes the SQL promise concurrently with both databases.
    validationReady?.catch(() => undefined);
    const progress: number[] = [];
    const load = cachedBinary(releaseUrl, {
      validationReady,
      database: "release",
      snapshot,
      signal: controller.signal,
      progress: (value) => progress.push(value),
      validate: async (data, source) => {
        if (scenario === "cancel validation") controller.abort();
        if (
          scenario === "both invalid" ||
          (scenario === "invalid" &&
            new TextDecoder().decode(data) === "database")
        )
          throw Error("invalid SQLite");
        assert.equal(
          source,
          ["match", "invalid", "cancel validation"].includes(scenario)
            ? "recovery"
            : "download",
        );
      },
    });
    if (scenario === "cancel") {
      await assert.rejects(load, /取消/);
      assert.deepEqual(calls, ["HEAD"]);
    } else if (scenario === "wasm") {
      await assert.rejects(load, /WASM unavailable/);
      assert.deepEqual(calls, ["HEAD", snapshot.fileName]);
      assert.deepEqual(progress, []);
    } else if (scenario === "cancel validation") {
      await assert.rejects(load, /取消/);
      assert.deepEqual(calls, ["HEAD", snapshot.fileName]);
      assert.deepEqual(progress, []);
    } else if (scenario === "both invalid") {
      await assert.rejects(load, /invalid SQLite/);
      assert.deepEqual(calls, ["HEAD", snapshot.fileName, "bytes=0-4999999"]);
      assert.ok(!progress.includes(1));
    } else {
      assert.equal(
        new TextDecoder().decode(await load),
        scenario === "match" ? "database" : "fallback",
      );
      assert.deepEqual(calls, [
        "HEAD",
        ...(scenario === "changed" ? [] : [snapshot.fileName]),
        ...(scenario === "match" ? [] : ["bytes=0-4999999"]),
      ]);
    }
  });
}
