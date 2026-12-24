import assert from "node:assert/strict";
import { test } from "node:test";

import { replayUrl } from "../../src/infra/replayUrl.ts";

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
