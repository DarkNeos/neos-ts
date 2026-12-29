import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import YGOProDeck from "ygopro-deck-encode";

// OCG 2026.10 (0xac64e7a1), restricted cards in the old and new starters.
// The live test also checks the server's full list as it changes.
const limits = new Map([
  [27552504, 0],
  [24224830, 0],
  [50588353, 0],
  [79606837, 1],
  [23434538, 1],
  [94145021, 1],
  [83326048, 1],
  [18144506, 1],
  [73628505, 1],
  [32807846, 1],
  [52340444, 1],
  [23002292, 1],
  [81439173, 1],
  [65681983, 1],
  [14558127, 2],
  [63166095, 2],
  [48130397, 2],
]);

for (const [name, sizes] of [
  ["Drytron", [40, 15, 0]],
  ["Hero", [40, 15, 14]],
  ["Sky Striker Ace", [44, 15, 15]],
] as const) {
  test(`${name} respects the room limits across all three zones`, async () => {
    const file = await readFile(
      `neos-assets/structure-decks/${name}.ydk`,
      "utf8",
    );
    const { main, extra, side } = YGOProDeck.fromYdkString(file);
    assert.deepEqual([main.length, extra.length, side.length], sizes);
    const counts = new Map<number, number>();
    for (const code of [...main, ...extra, ...side]) {
      const count = (counts.get(code) ?? 0) + 1;
      const limit = limits.get(code) ?? 3;
      assert.ok(count <= limit, `${code} has ${count} copies, limit ${limit}`);
      counts.set(code, count);
    }
  });
}
