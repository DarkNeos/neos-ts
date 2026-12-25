import assert from "node:assert/strict";
import test from "node:test";

import { defaultOptions, type Options } from "../../src/api/mycard/options.ts";
import {
  mycardRoomNumberLimits,
  validateMycardRoomNumbers,
} from "../../src/service/room/mycardRoomOptions.ts";

const options = (patch: Partial<Options> = {}): Options => ({
  ...defaultOptions,
  ...patch,
});

test("MyCard limits mirror the packed fields of the create-room header", () => {
  assert.deepEqual(mycardRoomNumberLimits.start_lp, { min: 1, max: 65535 });
  assert.deepEqual(mycardRoomNumberLimits.start_lp_tag, { min: 1, max: 65535 });
  assert.deepEqual(mycardRoomNumberLimits.start_hand, { min: 0, max: 15 });
  assert.deepEqual(mycardRoomNumberLimits.draw_count, { min: 0, max: 15 });
});

test("default MyCard options are valid", () => {
  assert.deepEqual(validateMycardRoomNumbers(options()), []);
});

test("values outside the encodable ranges are reported with their bounds", () => {
  const issues = validateMycardRoomNumbers(
    options({ start_lp: 0, start_hand: 16, draw_count: 16 }),
  );
  assert.deepEqual(
    issues.map((issue) => [issue.field, issue.min, issue.max]),
    [
      ["start_lp", 1, 65535],
      ["start_hand", 0, 15],
      ["draw_count", 0, 15],
    ],
  );
  assert.deepEqual(
    validateMycardRoomNumbers(
      options({ start_lp: 65535, start_hand: 15, draw_count: 15 }),
    ),
    [],
  );
});

test("the active tag LP field is checked instead of the hidden start_lp", () => {
  assert.deepEqual(
    validateMycardRoomNumbers(
      options({ mode: 2, start_lp: 0, start_lp_tag: 16000 }),
    ),
    [],
  );
  assert.deepEqual(
    validateMycardRoomNumbers(
      options({ mode: 2, start_lp: 0, start_lp_tag: 65536 }),
    ),
    [{ field: "start_lp_tag", min: 1, max: 65535, value: 65536 }],
  );
  assert.deepEqual(
    validateMycardRoomNumbers(
      options({ mode: 1, start_lp: 8000, start_lp_tag: 0 }),
    ),
    [],
  );
});

test("non-integer numbers are rejected instead of being truncated", () => {
  for (const value of [1.5, Number.NaN, Number.POSITIVE_INFINITY])
    assert.notEqual(
      validateMycardRoomNumbers(options({ start_lp: value })).length,
      0,
      String(value),
    );
});
