import assert from "node:assert/strict";
import test from "node:test";

import {
  createCardResourceFetcher,
  pfetch,
  ResourceHttpError,
  ResourceVersionError,
} from "../../src/infra/pfetch.ts";

const path = "/ygopro-database/zh-CN/cards.cdb?v=123";
const primary = "https://cards.example.test:444" + path;
const mirror = "https://backup.example.test" + path;
const fetchCardResource = createCardResourceFetcher({
  "https://cards.example.test:444/": "https://backup.example.test/",
});

test("the configured origin selects the mirror and preserves the resource path and query", async (t) => {
  const fetch = createCardResourceFetcher({
    "https://a.example.test/": "https://first.example.test/",
    "https://a.example.test:444/": "https://second.example.test:8443/",
  });
  const suffix = "/fr-FR/cards.cdb?v=42&locale=fr%2DFR";
  const calls: string[] = [];
  t.mock.method(globalThis, "fetch", async (url: string) => {
    calls.push(url);
    if (url.startsWith("https://a.example.test"))
      throw new TypeError("offline");
    return new Response("ok");
  });
  await fetch("https://a.example.test" + suffix);
  await fetch("https://a.example.test:444" + suffix);
  assert.deepEqual(calls, [
    "https://a.example.test" + suffix,
    "https://first.example.test" + suffix,
    "https://a.example.test:444" + suffix,
    "https://second.example.test:8443" + suffix,
  ]);
});

test("an empty or invalid map disables failover without blocking the original request", async (t) => {
  const calls: string[] = [];
  t.mock.method(globalThis, "fetch", async (url: string) => {
    calls.push(url);
    throw new TypeError("offline");
  });
  for (const target of [
    "",
    "not a URL",
    "http://example.test/",
    "https://example.test/sub/",
    "https://cards.example.test:444/",
  ]) {
    const fetch = createCardResourceFetcher(
      target ? { "https://cards.example.test:444/": target } : {},
    );
    await assert.rejects(fetch(primary));
    assert.deepEqual(calls.splice(0), [primary]);
  }
});

for (const side of ["source", "target"]) {
  test(`URL normalization cannot turn a malformed mirror ${side} into an origin`, async (t) => {
    const calls: string[] = [];
    t.mock.method(globalThis, "fetch", async (url: string) => {
      calls.push(url);
      throw new TypeError("offline");
    });
    const source = "https://cards.example.test:444";
    const target = "https://backup.example.test";
    const host = new URL(side === "source" ? source : target).host;
    for (const invalid of [
      "https:/" + host,
      "https:///" + host,
      "https://" + host + "/assets/..",
      "https://" + host + "/%2e",
      "https://" + host + "\\",
      "https://@" + host,
      "https://" + host + ":",
      "https://" + host + "/\n",
    ]) {
      const fetch = createCardResourceFetcher(
        side === "source" ? { [invalid]: target } : { [source]: invalid },
      );
      await assert.rejects(fetch(primary));
      assert.deepEqual(calls.splice(0), [primary], invalid);
    }
  });
}

test("unlisted, credentialed and relative URLs never go to a configured mirror", async (t) => {
  const calls: string[] = [];
  t.mock.method(globalThis, "fetch", async (url: string) => {
    calls.push(url);
    throw new TypeError("offline");
  });
  for (const url of [
    "https://cards.example.test" + path,
    "https://cards.example.test.evil.test:444" + path,
    "https://person@cards.example.test:444" + path,
    "blob:" + primary,
    path,
  ]) {
    await assert.rejects(fetchCardResource(url));
    assert.deepEqual(calls.splice(0), [url]);
  }
});

function segment(first: boolean, etag: string) {
  return new Response(first ? "abcd" : "efgh", {
    status: 206,
    headers: {
      "Content-Range": first ? "bytes 0-3/8" : "bytes 4-7/8",
      ...(etag ? { ETag: etag } : {}),
    },
  });
}

for (const responds of [true, false]) {
  test(`a stalled version check shares its five-second deadline with a ${
    responds ? "responsive" : "stalled"
  } mirror`, async (t) => {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    const version = "https://cards.example.test:444/version.txt";
    const alternate = "https://backup.example.test/version.txt";
    const calls: string[] = [];
    const cancelled: string[] = [];
    t.mock.method(
      globalThis,
      "fetch",
      async (url: string, init: RequestInit) => {
        calls.push(url);
        if (responds && url === alternate) return new Response("1792173550");
        return new Promise<Response>((_, reject) => {
          init.signal!.addEventListener("abort", () => {
            cancelled.push(url);
            reject(new Error("aborted"));
          });
        });
      },
    );
    const result = fetchCardResource(version, { timeoutMs: 5_000 });
    t.mock.timers.tick(2_499);
    assert.deepEqual(calls, [version]);
    t.mock.timers.tick(1);
    await Promise.resolve();
    assert.deepEqual(calls, [version, alternate]);
    if (responds) {
      assert.equal(await (await result).text(), "1792173550");
      assert.deepEqual(cancelled, [version]);
    } else {
      t.mock.timers.tick(2_499);
      assert.deepEqual(cancelled, []);
      t.mock.timers.tick(1);
      await assert.rejects(result);
      assert.deepEqual(cancelled, [version, alternate]);
    }
  });
}

test("a truncated first range is discarded and the mirror supplies the whole file", async (t) => {
  const calls: string[] = [];
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    const range = new Headers(init.headers).get("Range");
    calls.push(url + " " + range);
    if (url === primary)
      return new Response("xx", {
        status: 206,
        headers: { "Content-Range": "bytes 0-3/8" },
      });
    return segment(range === "bytes=0-3", "");
  });
  const response = await fetchCardResource(primary, { chunkSize: 4 });
  assert.equal(await response.text(), "abcdefgh");
  assert.deepEqual(calls, [
    primary + " bytes=0-3",
    mirror + " bytes=0-3",
    mirror + " bytes=4-7",
  ]);
});

for (const tag of ['"v1"', 'W/"v1"']) {
  test(`a wrong offset on the second range only switches sources with a strong ETag (${tag})`, async (t) => {
    const calls: string[] = [];
    t.mock.method(globalThis, "fetch", async (url: string) => {
      calls.push(url);
      return segment(url === primary, tag);
    });
    const response = fetchCardResource(primary, { chunkSize: 4 });
    if (tag === '"v1"') {
      assert.equal(await (await response).text(), "abcdefgh");
      assert.deepEqual(calls, [primary, primary, mirror]);
    } else {
      await assert.rejects(response);
      assert.deepEqual(calls, [primary, primary]);
    }
  });
}

test("bad offsets at both sources exhaust exactly three attempts", async (t) => {
  const calls: string[] = [];
  t.mock.method(globalThis, "fetch", async (url: string) => {
    calls.push(url);
    return segment(false, "");
  });
  await assert.rejects(fetchCardResource(primary, { chunkSize: 4 }));
  assert.deepEqual(calls, [primary, mirror, primary]);
});

for (const fault of ["offset", "truncated"]) {
  test(`a mirror range error (${fault}) leaves the last attempt for the original source`, async (t) => {
    const calls: string[] = [];
    t.mock.method(
      globalThis,
      "fetch",
      async (url: string, init: RequestInit) => {
        const range = new Headers(init.headers).get("Range");
        calls.push(url + " " + range);
        if (calls.length === 2) throw new TypeError("connection lost");
        if (url === mirror) {
          if (fault === "offset") return segment(true, '"v1"');
          return new Response("ef", {
            status: 206,
            headers: { "Content-Range": "bytes 4-7/8", ETag: '"v1"' },
          });
        }
        return segment(range === "bytes=0-3", '"v1"');
      },
    );
    const response = await fetchCardResource(primary, { chunkSize: 4 });
    assert.equal(await response.text(), "abcdefgh");
    assert.deepEqual(calls, [
      primary + " bytes=0-3",
      primary + " bytes=4-7",
      mirror + " bytes=4-7",
      primary + " bytes=4-7",
    ]);
  });
}

test("a stalled range mirror yields to a final full-timeout attempt on the original source", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const calls: string[] = [];
  const signals: AbortSignal[] = [];
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    calls.push(url + " " + new Headers(init.headers).get("Range"));
    const signal = init.signal!;
    signals.push(signal);
    if (calls.length === 1) throw new TypeError("offline");
    return new Promise<Response>((resolve, reject) => {
      signal.addEventListener("abort", () => reject(new Error("timeout")));
      if (url === primary)
        setTimeout(() => resolve(new Response("abcd")), 29_999);
    });
  });

  const download = fetchCardResource(primary, { chunkSize: 4 });
  await new Promise<void>((resolve) => setImmediate(resolve));
  t.mock.timers.tick(7_999);
  assert.equal(signals[1].aborted, false);
  t.mock.timers.tick(1);
  await new Promise<void>((resolve) => setImmediate(resolve));
  assert.equal(signals[1].aborted, true);
  assert.deepEqual(calls, [
    primary + " bytes=0-3",
    mirror + " bytes=0-3",
    primary + " bytes=0-3",
  ]);
  t.mock.timers.tick(29_999);
  assert.equal(signals[2].aborted, false);
  assert.equal(await (await download).text(), "abcd");
});

test("a stalled first connection switches once and keeps using the working source", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const calls: string[] = [];
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    const range = new Headers(init.headers).get("Range");
    calls.push(url + " " + range);
    if (url === primary) {
      return new Promise<Response>((_, reject) =>
        init.signal!.addEventListener("abort", () =>
          reject(new Error("timeout")),
        ),
      );
    }
    return segment(range === "bytes=0-3", '"v1"');
  });
  const download = fetchCardResource(primary, { chunkSize: 4 });
  t.mock.timers.tick(8_000);
  assert.equal(await (await download).text(), "abcdefgh");
  assert.deepEqual(calls, [
    primary + " bytes=0-3",
    mirror + " bytes=0-3",
    mirror + " bytes=4-7",
  ]);
});

for (const tag of [
  '"same"',
  'W/"weak"',
  '"partial',
  '"bad tag"',
  '"bad\ttag"',
  '"bad\x7ftag"',
  "",
]) {
  test(`switching sources after the first range requires a strong ETag (${
    tag || "absent"
  })`, async (t) => {
    const calls: string[] = [];
    t.mock.method(globalThis, "fetch", async (url: string) => {
      calls.push(url);
      if (calls.length === 2) throw new TypeError("connection lost");
      return segment(calls.length === 1, tag);
    });
    const response = await fetchCardResource(primary, { chunkSize: 4 });
    assert.equal(await response.text(), "abcdefgh");
    assert.deepEqual(calls, [
      primary,
      primary,
      tag === '"same"' ? mirror : primary,
    ]);
  });
}

for (const compressed of [false, true]) {
  test(`a full download after a ${
    compressed ? "compressed" : "hidden"
  } range can change source without mixing bytes`, async (t) => {
    const calls: [string, string | null][] = [];
    const current = compressed ? mirror : primary;
    const alternate = compressed ? primary : mirror;
    t.mock.method(
      globalThis,
      "fetch",
      async (url: string, init: RequestInit) => {
        const range = new Headers(init.headers).get("Range");
        calls.push([url, range]);
        if (range && url === current) {
          const response = segment(range === "bytes=0-3", "");
          if (range === "bytes=4-7") {
            if (compressed) response.headers.set("Content-Encoding", "gzip");
            else response.headers.delete("Content-Range");
          }
          return response;
        }
        if (!range && url === alternate) return new Response("12345678");
        throw new TypeError("connection lost");
      },
    );
    const response = await fetchCardResource(primary, { chunkSize: 4 });
    assert.equal(await response.text(), "12345678");
    assert.deepEqual(calls, [
      ...(compressed ? [[primary, "bytes=0-3"]] : []),
      [current, "bytes=0-3"],
      [current, "bytes=4-7"],
      [current, null],
      [alternate, null],
    ]);
  });
}

test("a mirror with a different version cannot complete the original response", async (t) => {
  const calls: string[] = [];
  t.mock.method(globalThis, "fetch", async (url: string) => {
    calls.push(url);
    if (calls.length === 2) return new Response(null, { status: 503 });
    return url === primary ? segment(true, '"v1"') : segment(false, '"v2"');
  });
  await assert.rejects(
    fetchCardResource(primary, { chunkSize: 4 }),
    ResourceVersionError,
  );
  assert.deepEqual(calls, [primary, primary, mirror]);
});

test("aborting a card request prevents failover, and generic and custom URLs stay single-source", async (t) => {
  const controller = new AbortController();
  const other = "https://example.test" + path;
  const calls: string[] = [];
  t.mock.method(globalThis, "fetch", async (url: string) => {
    calls.push(url);
    controller.abort();
    throw new TypeError("unavailable");
  });
  await assert.rejects(
    fetchCardResource(primary, { init: { signal: controller.signal } }),
  );
  await assert.rejects(pfetch(primary));
  await assert.rejects(fetchCardResource(other));
  assert.deepEqual(calls, [primary, primary, other]);
});

test("a slow primary can still finish if the alternate is unavailable", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const calls: string[] = [];
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    calls.push(url);
    if (url === mirror) throw new TypeError("mirror unavailable");
    return new Promise<Response>((resolve, reject) => {
      init.signal!.addEventListener("abort", () =>
        reject(new Error("aborted")),
      );
      setTimeout(() => resolve(new Response("complete")), 10_000);
    });
  });
  const download = fetchCardResource(primary);
  t.mock.timers.tick(8_000);
  await Promise.resolve();
  assert.deepEqual(calls, [primary, mirror]);
  t.mock.timers.tick(2_000);
  assert.equal(await (await download).text(), "complete");
});

for (const reason of ["mirror wins", "caller aborts", "deadline expires"]) {
  test(`a slow complete download cancels outstanding requests when the ${reason}`, async (t) => {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    const controller = new AbortController();
    const aborted: string[] = [];
    const calls: string[] = [];
    t.mock.method(
      globalThis,
      "fetch",
      async (url: string, init: RequestInit) => {
        calls.push(url);
        if (url === mirror && reason === "mirror wins")
          return new Response("alternate");
        return new Promise<Response>((_, reject) => {
          init.signal!.addEventListener("abort", () => {
            aborted.push(url);
            reject(new Error("aborted"));
          });
        });
      },
    );
    const download = fetchCardResource(primary, {
      init: { signal: controller.signal },
    });
    t.mock.timers.tick(8_000);
    await Promise.resolve();
    assert.deepEqual(calls, [primary, mirror]);
    if (reason === "mirror wins") {
      assert.equal(await (await download).text(), "alternate");
      assert.deepEqual(aborted, [primary]);
    } else {
      if (reason === "caller aborts") controller.abort();
      else t.mock.timers.tick(22_000);
      await assert.rejects(download);
      assert.deepEqual(aborted, [primary, mirror]);
    }
  });
}

for (const status of [200, 206]) {
  test(`a config download without a mirror rejects partial HTTP ${status} responses`, async (t) => {
    const fetch = createCardResourceFetcher({});
    const version = "https://cards.example.test:444/version.txt";
    const calls: string[] = [];
    t.mock.method(globalThis, "fetch", async (url: string) => {
      calls.push(url);
      return new Response("17921", {
        status,
        headers: status === 200 ? { "Content-Range": "bytes 0-4/10" } : {},
      });
    });
    await assert.rejects(fetch(version));
    assert.deepEqual(calls, [version]);
  });

  test(`a partial primary response (HTTP ${status}) cannot win a full download`, async (t) => {
    const calls: string[] = [];
    t.mock.method(globalThis, "fetch", async (url: string) => {
      calls.push(url);
      return url === primary
        ? new Response("abc", {
            status,
            headers: { "Content-Range": "bytes 0-2/7" },
          })
        : new Response("abcdefg");
    });
    assert.equal(await (await fetchCardResource(primary)).text(), "abcdefg");
    assert.deepEqual(calls, [primary, mirror]);
  });
}

test("an early partial mirror response cannot cancel a complete primary transfer", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const calls: string[] = [];
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    calls.push(url);
    if (url === mirror) return new Response("abc", { status: 206 });
    return new Promise<Response>((resolve, reject) => {
      init.signal!.addEventListener("abort", () =>
        reject(new Error("aborted")),
      );
      setTimeout(() => resolve(new Response("abcdefg")), 10_000);
    });
  });
  const download = fetchCardResource(primary);
  t.mock.timers.tick(8_000);
  await new Promise<void>((resolve) => setImmediate(resolve));
  assert.deepEqual(calls, [primary, mirror]);
  t.mock.timers.tick(2_000);
  assert.equal(await (await download).text(), "abcdefg");
});

test("a range mislabeled as 200 restarts a full transfer and rejects two partial responses", async (t) => {
  const ranges: (string | null)[] = [];
  t.mock.method(
    globalThis,
    "fetch",
    async (_url: string, init: RequestInit) => {
      ranges.push(new Headers(init.headers).get("Range"));
      return new Response("abc", {
        status: 200,
        headers: { "Content-Range": "bytes 0-2/7" },
      });
    },
  );
  await assert.rejects(fetchCardResource(primary, { chunkSize: 4 }));
  assert.deepEqual(ranges, ["bytes=0-3", null, null]);
});

for (const status of [200, 206, 503]) {
  test(`HTTP ${status} with unusable headers does not wait for an endless body`, async (t) => {
    let cancelled = false;
    const calls: string[] = [];
    t.mock.method(globalThis, "fetch", async (url: string) => {
      calls.push(url);
      if (url === mirror) return new Response("complete");
      const stream = new ReadableStream({
        cancel() {
          cancelled = true;
        },
      });
      return new Response(stream, {
        status,
        headers: status === 200 ? { "Content-Range": "bytes 0-2/7" } : {},
      });
    });
    const response = await fetchCardResource(primary);
    assert.equal(await response.text(), "complete");
    assert.deepEqual(calls, [primary, mirror]);
    assert.equal(cancelled, true);
  });
}

test("a rejected error body cannot hide the HTTP failure", async (t) => {
  t.mock.method(
    globalThis,
    "fetch",
    async () =>
      new Response(
        new ReadableStream({
          cancel() {
            throw new Error("connection lost");
          },
        }),
        { status: 503 },
      ),
  );
  await assert.rejects(
    pfetch(primary),
    (error: unknown) =>
      error instanceof ResourceHttpError && error.status === 503,
  );
});

for (const fault of ["compressed", "hidden", "mislabeled"]) {
  test(`a stalled ${fault} range immediately falls back to a complete GET`, async (t) => {
    const calls: (string | null)[] = [];
    let cancelled = false;
    t.mock.method(
      globalThis,
      "fetch",
      async (_url: string, init: RequestInit) => {
        const range = new Headers(init.headers).get("Range");
        calls.push(range);
        if (!range) return new Response("complete");
        const headers = new Headers();
        if (fault !== "hidden") headers.set("Content-Range", "bytes 0-3/8");
        if (fault === "compressed") headers.set("Content-Encoding", "gzip");
        return new Response(
          new ReadableStream({
            cancel() {
              cancelled = true;
            },
          }),
          { status: fault === "mislabeled" ? 200 : 206, headers },
        );
      },
    );
    const result = await fetchCardResource(primary, { chunkSize: 4 });
    assert.equal(await result.text(), "complete");
    assert.equal(cancelled, true);
    assert.deepEqual(calls, ["bytes=0-3", null]);
  });
}

test("a stalled second range with a different ETag is rejected before reading its body", async (t) => {
  let requests = 0;
  let cancelled = false;
  t.mock.method(globalThis, "fetch", async () => {
    if (++requests === 1) return segment(true, '"v1"');
    return new Response(
      new ReadableStream({
        cancel() {
          cancelled = true;
        },
      }),
      {
        status: 206,
        headers: { "Content-Range": "bytes 4-7/8", ETag: '"v2"' },
      },
    );
  });
  await assert.rejects(
    fetchCardResource(primary, { chunkSize: 4 }),
    ResourceVersionError,
  );
  assert.equal(cancelled, true);
  assert.equal(requests, 2);
});

for (const status of [200, 206]) {
  test(`a single-source fallback cannot cache a partial HTTP ${status} response`, async (t) => {
    const custom = "https://example.test" + path;
    const calls: [string, string | null][] = [];
    const progress: number[] = [];
    t.mock.method(
      globalThis,
      "fetch",
      async (url: string, init: RequestInit) => {
        const range = new Headers(init.headers).get("range");
        calls.push([url, range]);
        if (range) return new Response("part", { status: 206 });
        return new Response("part", {
          status,
          headers: { "Content-Range": "bytes 0-3/8" },
        });
      },
    );
    await assert.rejects(
      fetchCardResource(custom, {
        chunkSize: 4,
        progressCallback: (value) => progress.push(value),
      }),
    );
    assert.deepEqual(calls, [
      [custom, "bytes=0-3"],
      [custom, null],
    ]);
    assert.ok(!progress.includes(1));
  });
}

test("a caller-supplied Range still returns the requested partial response", async (t) => {
  t.mock.method(globalThis, "fetch", async () => segment(true, '"v1"'));
  const response = await pfetch(primary, {
    init: { headers: { Range: "bytes=0-3" } },
  });
  assert.equal(response.status, 206);
  assert.equal(await response.text(), "abcd");
});
