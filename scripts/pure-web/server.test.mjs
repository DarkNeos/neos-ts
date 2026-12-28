import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { serve } from "./server.mjs";

test("count bytes actually served for full, partial and HEAD requests", async (t) => {
  const root = mkdtempSync(join(tmpdir(), "neos-ranges-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(join(root, "assets"));
  writeFileSync(join(root, "assets", "sample"), "abcdef");
  const responses = [];
  const server = createServer(
    serve(root, null, new Set(), { current: responses }),
  );
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => server.close());
  const url = "http://127.0.0.1:" + server.address().port + "/sample";
  for (const [range, status, body, contentRange] of [
    [null, 200, "abcdef", null],
    ["1-3", 206, "bcd", "bytes 1-3/6"],
    ["4-99", 206, "ef", "bytes 4-5/6"],
    ["2-", 206, "cdef", "bytes 2-5/6"],
    ["-3", 206, "def", "bytes 3-5/6"],
    ["-9", 206, "abcdef", "bytes 0-5/6"],
    ["6-", 416, "", "bytes */6"],
    ["-0", 416, "", "bytes */6"],
  ]) {
    const res = await fetch(url, {
      headers: range ? { Range: "bytes=" + range } : {},
    });
    assert.equal(res.status, status);
    assert.equal(res.headers.get("Content-Range"), contentRange);
    assert.equal(await res.text(), body);
    assert.equal(responses.at(-1)[2], body.length);
  }
  const head = await fetch(url, { method: "HEAD" });
  assert.equal(head.headers.get("Content-Length"), "6");
  assert.equal(responses.at(-1)[2], 0);
});

test("finishing a previous page's response leaves the current page's byte count alone", async (t) => {
  const previous = [];
  const log = { current: previous };
  const handler = serve(".", null, new Set(), log);
  const server = createServer((request, response) => {
    handler(request, response);
    log.current = [];
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => server.close());
  const res = await fetch(
    "http://127.0.0.1:" + server.address().port + "/api/mdpro3/deck/list",
  );
  assert.equal((await res.arrayBuffer()).byteLength, previous[0][2]);
  assert.deepEqual(log.current, []);
});
