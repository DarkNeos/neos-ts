import assert from "node:assert/strict";
import test from "node:test";

import { YGOProStocHsPlayerEnter } from "ygopro-msg-encode";

import { RoomMenu } from "../../src/service/room/aiMenu.ts";
import {
  RematchHandshake,
  waitingTitle,
} from "../../src/service/room/rematch.ts";

const rules = {
  mode: 0,
  start_lp: 6000,
  start_hand: 5,
  draw_count: 1,
  time_limit: 180,
  lflist: 123,
  rule: 0,
  duel_rule: 5,
  no_check_deck: true,
  no_shuffle_deck: false,
};
const joined = { msg: "stoc_join_game", stoc_join_game: rules } as const;
const role = (self_type: 1 | 2 | 100, is_host: boolean) =>
  ({
    msg: "stoc_type_change",
    stoc_type_change: { self_type, is_host },
  }) as const;
const player = (pos: number, name: string) =>
  ({
    msg: "stoc_hs_player_enter",
    stoc_hs_player_enter: { pos, name },
  }) as const;
const guest = () =>
  new RematchHandshake({ host: false, peers: ["Host"], rules });

test("a guest needs the original peer, a seated role and matching rules", () => {
  const check = guest();
  check.accept(joined);
  check.accept(role(2, false));
  check.accept(player(1, "Guest"));
  assert.equal(check.confirmed, false);
  check.accept(player(0, "Host"));
  assert.equal(check.confirmed, true);
  const host = new RematchHandshake({ host: true, peers: ["Guest"], rules });
  host.accept(joined);
  host.accept(role(1, true));
  host.accept(player(0, "Host"));
  assert.equal(host.confirmed, true);
});

test("reject an observer, an accidental host, a different opponent, changed rules and old duel traffic", () => {
  for (const packet of [
    role(100, false),
    role(1, true),
    { msg: "stoc_duel_end", stoc_duel_end: {} } as const,
  ])
    assert.throws(() => guest().accept(packet));
  const check = guest();
  check.accept(player(0, "Stranger"));
  assert.throws(() => check.accept(role(2, false)));
  for (const changed of [
    { start_lp: 8000 },
    { mode: 1 },
    { no_check_deck: false },
    { lflist: 0 },
  ])
    assert.throws(() =>
      guest().accept({ ...joined, stoc_join_game: { ...rules, ...changed } }),
    );
});

test("the room list distinguishes waiting entries from games and handles clipped codes", () => {
  assert.equal(waitingTitle(" test "), "W|test");
  const code = "NC,LP6000#1234🎉AB";
  const clipped = ("W|" + code).slice(0, 17) + "..";
  const bytes = new YGOProStocHsPlayerEnter()
    .fromPartial({ name: clipped, pos: 0 })
    .toFullPayload();
  assert.equal(
    waitingTitle(code),
    new YGOProStocHsPlayerEnter().fromPayload(bytes.subarray(3)).name,
  );
  assert.equal(waitingTitle("NC,LP6000#123🎉ABC"), "W|NC,LP6000#123🎉..");
  const list = new RoomMenu(4, "L");
  const title = waitingTitle("NC,LP6000#1234567890");
  assert.equal(title, "W|NC,LP6000#12345..");
  for (const [pos, name] of [
    "W|abc",
    "G2S|def",
    "G1T3|ghi",
    "下一页",
  ].entries()) {
    const page = list.enter(pos, name);
    if (pos === 3) assert.equal(page, "next");
  }
  list.enter(0, "上一页");
  list.enter(1, "G1T3|ghi");
  list.enter(2, title);
  assert.deepEqual(list.enter(3, "W|jkl"), [
    "W|abc",
    "G2S|def",
    "G1T3|ghi",
    "G1T3|ghi",
    title,
    "W|jkl",
  ]);
  const invalid = new RoomMenu(2, "L");
  invalid.enter(0, "player");
  assert.throws(() => invalid.enter(1, ""));
});

test("only pre-join system notices identify a reconnect offer", () => {
  for (const msg of [
    "[Server]: 你有未完成的对局，即将重新连接",
    "You will be reconnected to your previous game.",
  ]) {
    const notice = (player: number) =>
      ({ msg: "stoc_chat", stoc_chat: { player, msg } }) as const;
    const check = guest();
    check.accept(notice(0));
    assert.throws(() => check.accept(notice(14)));
    const normal = guest();
    normal.accept({
      msg: "stoc_chat",
      stoc_chat: { player: 14, msg: "Welcome" },
    });
    normal.accept(joined);
    normal.accept(notice(14));
  }
});

test("clipped room pages can repeat before the target but paging is bounded", () => {
  const list = new RoomMenu(4, "L");
  function page(rows: string[]) {
    let result;
    for (const [pos, title] of rows.entries()) result = list.enter(pos, title);
    return result;
  }
  const codes = ["111", "222", "333", "444"].map((suffix) =>
    waitingTitle("NC,LP6000,TM2,NS#" + suffix),
  );
  assert.equal(page(["W|first", "W|second", "W|third", "下一页"]), "next");
  const middle = ["上一页", codes[0], codes[1], "下一页"];
  assert.equal(page(middle), "next");
  assert.equal(page(["上一页", codes[2], codes[3], "下一页"]), "next");
  const result = page(["上一页", "W|last", "W|target", "W|other"]);
  assert.ok(Array.isArray(result) && result.includes("W|target"));
  const loop = new RoomMenu(4, "L");
  assert.throws(() => {
    for (let i = 0; i < 130; i++) {
      const row = i === 0 ? ["W|1", "W|2", "W|3", "下一页"] : middle;
      for (const [pos, title] of row.entries()) loop.enter(pos, title);
    }
  }, /Room list too long/);
});
