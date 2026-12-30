import assert from "node:assert/strict";
import test from "node:test";

import { createFrameRateSampler } from "../../src/ui/Duel/PlayMat/LifeBar/frameRate.ts";

test("measures intervals from the first timestamp and reuses the boundary frame", () => {
  const sample = createFrameRateSampler();
  for (let i = 0; i < 72; i++) {
    assert.equal(sample((i * 500) / 72), undefined);
  }
  assert.equal(sample(500), 144);
  for (let i = 1; i < 25; i++) {
    assert.equal(sample(500 + i * 20), undefined);
  }
  assert.equal(sample(1000), 50);
});

test("includes foreground stalls in elapsed time and recovers in the next window", () => {
  const sample = createFrameRateSampler();
  assert.equal(sample(3200), undefined);
  assert.equal(sample(3216), undefined);
  assert.equal(sample(3950), 3);
  assert.equal(sample(5200), 1);
  for (let i = 1; i <= 30; i++) sample(5200 + i * 16);
  assert.equal(sample(5700), 62);
});
