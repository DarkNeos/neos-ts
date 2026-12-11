import assert from "node:assert/strict";
import test from "node:test";

import { roomSeatsBySide } from "../../src/api/ocgcore/duelSeats.ts";

test("each viewer maps the starting engine side to the same team of room seats", () => {
  for (const size of [1, 2] as const) {
    for (const firstTeam of [0, 1]) {
      const expected =
        size === 2
          ? [
              [0, 1],
              [2, 3],
            ]
          : [[0], [1]];
      if (firstTeam === 1) expected.reverse();
      for (let seat = 0; seat < 2 * size; seat++) {
        const localSide = Math.floor(seat / size) ^ firstTeam;
        assert.deepEqual(roomSeatsBySide(seat, localSide, size), expected);
      }
      assert.deepEqual(roomSeatsBySide(0, firstTeam, size), expected);
    }
  }
});
