import assert from "node:assert/strict";
import { test } from "node:test";

import { DuelChoice } from "../../src/stores/duelChoice.ts";
import { type DuelAction, onDuelAction } from "../../src/stores/duelAction.ts";
import { openDuelList, toggleOption } from "../../src/stores/duelList.ts";

test("a single option can be replaced or toggled off, including response zero", () => {
  const first = toggleOption([], 0, 1);
  const second = toggleOption(first, 17, 1);
  assert.deepEqual(first, [0]);
  assert.deepEqual(second, [17]);
  assert.deepEqual(toggleOption(second, 17, 1), []);
});

test("independent option bits preserve the others when removed", () => {
  const selected = toggleOption([8], 1, 2);
  assert.deepEqual(selected, [8, 1]);
  assert.deepEqual(toggleOption(selected, 8, 2), [1]);
});

test("an old ordered list cannot edit or clear a replacement", (t) => {
  const events: DuelAction[] = [];
  t.after(onDuelAction((event) => events.push(event)));
  const choice = new DuelChoice<number[]>(() => {});
  const open = () =>
    openDuelList(choice, [{ response: 0 }, { response: 1 }], 2, {
      kind: "sort",
      respond: () => true,
    })!.list;
  const first = open();
  assert.equal(first.toggle(1, "agent"), true);
  const next = open();
  assert.deepEqual([...next.selected], []);
  assert.equal(next.toggle(0), true);
  first.clear();
  assert.equal(first.toggle(1, "agent"), false);
  assert.deepEqual([...next.selected], [0]);
  assert.deepEqual(events, [
    { kind: "sort", initiator: "agent", stage: "edit" },
    { kind: "sort", initiator: "human", stage: "edit" },
  ]);
});
