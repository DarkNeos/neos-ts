import assert from "node:assert/strict";
import test from "node:test";

import {
  analyze,
  compare,
  median,
  percentile,
  replayMetrics,
} from "./stats.mjs";

test("pool input samples, retain per-round ranges and compare against main", () => {
  assert.equal(median([9, 2, 3, 1]), 2.5);
  assert.equal(percentile([...Array(20).keys()], 0.95), 18);
  assert.throws(() => median([]));
  assert.equal(compare([0], [1]).relative, null);
  const row = compare(
    [
      [4, 2],
      [1, 3],
    ],
    [
      [2, 1],
      [2, 1],
    ],
  );
  assert.equal(row.main.n, 4);
  assert.deepEqual([row.main.low, row.main.high], [2, 3]);
  assert.deepEqual(row.paired, [-1.5, -0.5]);
  assert.equal(row.delta, -1);
  assert.equal(row.relative, -40);
});
test("clip to playback boundaries, count gaps strictly over 50 ms and only excess blocking", () => {
  const m = replayMetrics({
    frames: [
      [0, 0],
      [100, 3],
      [150, 5],
      [201, 56],
      [216, 57],
      [235, 86],
      [255, 87],
      [275, 114],
      [500, 120],
    ],
    tasks: [
      [0, 80],
      [100, 70],
      [235, 50],
      [275, 90],
    ],
    opening: 1,
  });
  assert.equal(m.intervals, 6);
  assert.equal(m.slow, 100 / 6);
  assert.equal(m.duration, 175);
  assert.equal(m.gap99, 51);
  assert.equal(m.long, 2);
  assert.equal(m.blocking, 20);
});
test("discard warmup, failed and unpaired trials before enforcing the minimum", () => {
  const rows = [];
  for (let pair = 0; pair <= 6; pair++)
    for (const build of ["main", "parity"])
      for (const cache of ["cold", "warm"])
        for (const scenario of ["editor", "choices", "replay"]) {
          rows.push({
            pair,
            build,
            cache,
            scenario,
            data: {
              lobby: { ms: 1, bytes: 1, bodyBytes: 1 },
              enter: 1,
              searches: [{ ms: 1 }, { ms: 2 }],
              field: [1],
              popup: [1],
              frames: [
                [0, 3],
                [1, 5],
                [2, 56],
                [3, 57],
                [4, 86],
                [5, 87],
                [6, 114],
              ],
              tasks: [],
              opening: 1,
            },
          });
        }
  rows.at(-1).failure = "bad render";
  assert.deepEqual(analyze(rows).replay.valid, [1, 2, 3, 4, 5]);
  assert.throws(() => analyze(rows.slice(0, -13)), /five complete pairs/);
});

test("never turn a skipped move into a zero latency", () => {
  assert.throws(
    () =>
      replayMetrics({
        frames: [
          [0, 3],
          [10, 5],
          [20, 55],
          [30, 57],
          [40, 86],
          [50, 87],
          [60, 114],
        ],
        tasks: [],
        opening: 1,
      }),
    /collapsed replay action/,
  );
});
