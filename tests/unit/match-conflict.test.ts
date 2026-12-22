import assert from "node:assert/strict";
import test from "node:test";

import { readConflict } from "../../src/api/mycard/match.ts";

test("409 preserves public explanations and server retry intervals", async () => {
  assert.deepEqual(
    await readConflict(
      Response.json({ error: { message: "Still queued" }, retry_after: 30 }),
    ),
    { conflict: true, reason: "Still queued", retryAfter: 30 },
  );
  assert.equal(
    (await readConflict(new Response("Room active"))).reason,
    "Room active",
  );
  assert.equal(
    (await readConflict(new Response("", { headers: { "Retry-After": "15" } })))
      .retryAfter,
    15,
  );
});
test("opaque and sensitive conflicts do not expose raw responses", async () => {
  for (const body of [
    "<html>proxy</html>",
    "Authorization: Basic xxx",
    '{"debug":"internal"}',
    "x".repeat(181),
  ]) {
    assert.equal((await readConflict(new Response(body))).reason, undefined);
  }
});
