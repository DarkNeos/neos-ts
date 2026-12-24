import assert from "node:assert/strict";
import test from "node:test";

import {
  AIMenu,
  isCustomAIRoom,
  resolveRoomAIs,
} from "../../src/service/room/aiMenu.ts";

function page(menu: AIMenu, slots: string[]) {
  return slots.map((name, index) => menu.enter(index, name)).at(-1);
}

test("server menus, solo and random codes are not ordinary rooms", () => {
  for (const code of [
    "",
    " ",
    " b ",
    "l",
    "s",
    "M",
    "t",
    "TOR",
    "omr",
    "ai",
    "AI,M#bot",
  ])
    assert.equal(isCustomAIRoom(code), false, code);
  for (const code of ["TAG#party", "M#1234", "sample", "NS,NC#room"])
    assert.equal(isCustomAIRoom(code), true, code);
});

test("the AI menu drops navigation and deduplicates the overlapping last page", () => {
  const menu = new AIMenu(4);
  const titles = "ABCDEFG".split("").map((id) => id + " - Deck" + id);
  assert.equal(page(menu, [...titles.slice(0, 3), "下一页"]), "next");
  assert.equal(page(menu, ["上一页", ...titles.slice(3, 5), "下一页"]), "next");
  assert.deepEqual(page(menu, ["上一页", ...titles.slice(4)]), titles);
  assert.deepEqual(page(new AIMenu(2), [titles[0], ""]), [titles[0]]);
  assert.deepEqual(
    page(new AIMenu(4), [...titles.slice(0, 3), ""]),
    titles.slice(0, 3),
  );
});

test("a real seat, out-of-order slot, invalid navigation or loop cannot turn pages", () => {
  const menu = new AIMenu(4);
  const bots = ["A - a", "B - b", "C - c"];
  assert.throws(() =>
    page(new AIMenu(4), ["guest", ...bots.slice(1), "下一页"]),
  );
  assert.throws(() => new AIMenu(4).enter(3, "下一页"));
  assert.throws(() => page(new AIMenu(4), ["上一页", ...bots]));
  assert.equal(page(menu, [...bots, "Next Page"]), "next");
  assert.throws(() =>
    page(menu, ["Previous Page", "A - a", "B - b", "Next Page"]),
  );
});

test("the snapshot can expand a title but cannot add opponents or supply a command", () => {
  const catalog = [
    { name: "伊芙·墨菲", deck: "Toadally Awesome" },
    { name: "Other", deck: "Hidden" },
  ];
  const [long, fresh, unknown, ...rest] = resolveRoomAIs(
    ["伊芙·墨菲 - Toadally Awe", "苏娜 - Elfnote", "New - 12345678901234"],
    catalog,
  );
  assert.equal(long.deck, "Toadally Awesome");
  assert.equal(long.identifier, "伊芙·墨菲");
  assert.equal(fresh.identifier, "苏娜");
  assert.equal(unknown.identifier, "New");
  assert.equal(unknown.deck, "12345678901234…");
  assert.deepEqual(rest, []);
});

test("namesakes require an unambiguous full deck ID, even across fields", () => {
  const bots = resolveRoomAIs(
    ["Echo - One", "Echo - Two", "Echo - 1234567890123", "Two - Other"],
    [{ name: "Echo", deck: "1234567890123456" }],
  );
  assert.deepEqual(
    bots.map((bot) => bot.identifier),
    ["One", undefined, undefined, "Other"],
  );
});
