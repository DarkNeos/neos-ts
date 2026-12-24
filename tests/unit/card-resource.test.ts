import assert from "node:assert/strict";
import test from "node:test";

import {
  fetchCardResource,
  pfetch,
  ResourceVersionError,
} from "../../src/infra/pfetch.ts";

const path = "/ygopro-database/zh-CN/cards.cdb?v=123";
const primary = "https://cdn02.moecube.com:444" + path;
const mirror = "https://cdncf.moecube.com" + path;

function segment(first: boolean, etag: string) {
  return new Response(first ? "abcd" : "efgh", {
    status: 206,
    headers: {
      "Content-Range": first ? "bytes 0-3/8" : "bytes 4-7/8",
      ...(etag ? { ETag: etag } : {}),
    },
  });
}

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
