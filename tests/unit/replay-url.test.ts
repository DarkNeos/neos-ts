import assert from "node:assert/strict";
import { test } from "node:test";

import {
  downloadReplay,
  MAX_REPLAY_DOWNLOAD_MIB,
  ReplayTooLarge,
  replayUrl,
} from "../../src/infra/replayUrl.ts";

test("replay links decode the outer URL exactly once", () => {
  const direct =
    "https://replays.example:8443/%E9%9B%AA.yrp2?key=a%2Fb%26c+%2B&part=1&part=2";
  for (const search of [
    "?url=" + encodeURIComponent(direct),
    new URLSearchParams({ url: direct }).toString(),
  ])
    assert.equal(replayUrl(search)?.href, direct);
  assert.equal(
    replayUrl("?url=" + encodeURIComponent(encodeURIComponent(direct))),
    undefined,
  );
  assert.equal(
    replayUrl("?url=HTTPS://example.com/replay")?.protocol,
    "https:",
  );
});

test("only absolute HTTPS replay links without credentials are accepted", () => {
  assert.equal(replayUrl(""), undefined);
  for (const url of [
    "",
    "/example.yrp",
    "//example.com/replay",
    "not a URL",
    "https:",
    "https:example.com",
    "https:///example.com",
    "https://invalid host",
    "https://example.com:bad",
    "https://user:password@example.com",
    "http://example.com/replay",
    "file:///replay.yrp",
    "data:application/octet-stream,abc",
  ])
    assert.equal(
      replayUrl(new URLSearchParams({ url }).toString()),
      undefined,
      url,
    );
});

for (const declared of [true, false]) {
  test(
    "cancels oversized downloads " +
      (declared ? "at the headers" : "while streaming"),
    async (t) => {
      let cancelled = false;
      let reads = 0;
      const chunk = new Uint8Array(1024 * 1024);
      const body = new ReadableStream(
        {
          pull(controller) {
            if (++reads > MAX_REPLAY_DOWNLOAD_MIB + 1)
              return controller.close();
            controller.enqueue(chunk);
          },
          cancel() {
            cancelled = true;
          },
        },
        { highWaterMark: 0 },
      );
      t.mock.method(
        globalThis,
        "fetch",
        async () =>
          new Response(body, {
            headers: declared
              ? {
                  "content-length": String(
                    MAX_REPLAY_DOWNLOAD_MIB * chunk.byteLength + 1,
                  ),
                }
              : {},
          }),
      );
      await assert.rejects(
        downloadReplay(
          new URL("https://replays.example/game"),
          new AbortController().signal,
        ),
        ReplayTooLarge,
      );
      assert.equal(reads, declared ? 0 : MAX_REPLAY_DOWNLOAD_MIB + 1);
      assert.equal(cancelled, true);
    },
  );
}
