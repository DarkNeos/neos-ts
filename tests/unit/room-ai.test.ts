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
  const rows = page(menu, ["上一页", ...titles.slice(4)]);
  assert.ok(Array.isArray(rows));
  const bots = resolveRoomAIs(rows, []);
  assert.deepEqual(
    bots.map((bot) => bot.title),
    titles,
  );
  assert.equal(bots[4].identifier, "E");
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
  const middle = ["Previous Page", "A - a", "B - b", "Next Page"];
  assert.equal(page(menu, middle), "next");
  assert.throws(() => page(menu, middle));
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

test("identical clipped rows and ambiguous separators cannot select the wrong AI", () => {
  const title = "Twin - 1234567890123";
  const rows = page(new AIMenu(2), [title, title]);
  assert.ok(Array.isArray(rows));
  const [collision] = resolveRoomAIs(rows, [
    { name: "Twin", deck: "1234567890123-B" },
  ]);
  assert.equal(collision.identifier, undefined);
  assert.equal(collision.deck, "1234567890123…");
  const [ambiguous, other] = resolveRoomAIs(
    ["Twin - X - Deck", "Deck - Other"],
    [],
  );
  assert.equal(ambiguous.identifier, undefined);
  assert.equal(other.identifier, "Other");
});

test("a menu clipped at the separator keeps other opponents usable", () => {
  const rows = page(new AIMenu(2), ["Alice - Blue", "LongCharacterName - "]);
  assert.ok(Array.isArray(rows));
  const [complete, clipped] = resolveRoomAIs(rows, []);
  assert.equal(complete.identifier, "Alice");
  assert.equal(clipped.deck, "…");
  assert.equal(clipped.identifier, undefined);
});

test("an earlier clipped deck can shadow a later name after any separator", () => {
  const [, hidden] = resolveRoomAIs(
    ["LongCharacterName - ", "Alice - Blue"],
    [],
  );
  assert.equal(hidden.identifier, undefined);
  const [, fallback] = resolveRoomAIs(
    ["LongName - Test - Al", "Alice - Blue"],
    [],
  );
  assert.equal(fallback.identifier, "Blue");
});

test("a partial separator can hide the entire deck after a name containing a dash", () => {
  for (const name of ["Twin - Variant1234", "Twin - Variant12345"]) {
    const partial = (name + " - Alice").slice(0, 20);
    const [before, unknown, after] = resolveRoomAIs(
      ["Safe - Deck", partial, "Alice - Blue"],
      [],
    );
    assert.equal(before.identifier, "Safe");
    assert.equal(unknown.identifier, undefined);
    assert.equal(after.identifier, undefined);
  }
});

test("a long name can hide some or all of the separator in an otherwise valid menu", () => {
  for (const length of [18, 19, 20, 21]) {
    const title = ("N".repeat(length) + " - Alice").slice(0, 20);
    const rows = page(new AIMenu(4), [
      "Bob - Green",
      title,
      "Alice - Blue",
      "",
    ]);
    assert.ok(Array.isArray(rows));
    const [bob, unknown, after] = resolveRoomAIs(rows, []);
    assert.equal(bob.identifier, "Bob");
    assert.equal(unknown.name, "N".repeat(Math.min(length, 20)));
    assert.equal(unknown.identifier, undefined);
    assert.equal(after.identifier, undefined);
  }
  const long = "N".repeat(20);
  assert.throws(() => page(new AIMenu(4), [long, long, long, "下一页"]));
});

test("overlapping clipped titles are not a repeated page", () => {
  const menu = new AIMenu(4);
  const same = "Twin - 1234567890123";
  assert.equal(page(menu, ["Bob - Green", same, same, "下一页"]), "next");
  assert.equal(page(menu, ["上一页", same, same, "下一页"]), "next");
  const rows = page(menu, ["上一页", same, "Alice - Blue", "Tom - Red"]);
  assert.ok(Array.isArray(rows));
  assert.deepEqual(
    resolveRoomAIs(rows, []).map((bot) => bot.identifier),
    ["Bob", undefined, "Alice", "Tom"],
  );
});

test("cached titles must identify an AI menu on the first page", () => {
  const clipped = "N".repeat(20);
  const first = [clipped, clipped, clipped];
  assert.throws(() => resolveRoomAIs(first, []));
  assert.throws(() =>
    resolveRoomAIs([...first, "Bob - Red", "Alice - Blue"], []),
  );
  assert.equal(resolveRoomAIs([...first, "Bob - Red"], []).length, 2);
});
