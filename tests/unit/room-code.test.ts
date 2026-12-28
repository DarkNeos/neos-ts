import assert from "node:assert/strict";
import test from "node:test";

import {
  buildRoomCode,
  initialRoomCodeOptions,
  isClassicServer,
  roomCodeTimeSeconds,
  roomCodeTimeToken,
  roomCodeTokens,
  supportsRoomCode,
  validateRoomCodeOptions,
  type RoomCodeOptions,
} from "../../src/service/room/roomCode.ts";

const options = (patch: Partial<RoomCodeOptions> = {}): RoomCodeOptions => ({
  ...initialRoomCodeOptions,
  ...patch,
});

test("the canonical example matches the 233 room-name syntax", () => {
  const result = buildRoomCode(
    options({ mode: "match", timeLimit: "10" }),
    "房间名",
    "Neos-xxxx",
    105,
  );
  assert.equal(result.password, "M,TM10#房间名");
  assert.deepEqual(result.issues, []);
});

test("empty room names still get a legal '#name' suffix", () => {
  const result = buildRoomCode(
    options({ mode: "match", timeLimit: "10" }),
    "  ",
    "Neos-xxxx",
    105,
  );
  assert.equal(result.password, "M,TM10#Neos-xxxx");
  assert.deepEqual(result.issues, []);
  assert.equal(
    buildRoomCode(options(), "", "Neos-xxxx", 105).password,
    "Neos-xxxx",
  );
});

test("an empty room name shortens its generated name to stay within the limit", () => {
  const result = buildRoomCode(
    options({
      timeLimit: "10",
      startHand: "6",
      drawCount: "2",
      banlist: "1",
    }),
    "",
    "Neos-itfm",
    105,
  );
  assert.equal(result.password, "TM10,ST6,DR2,LF1#Neo");
  assert.equal(result.password.length, 20);
  assert.deepEqual(result.issues, []);
});

test("codes that leave no room for a room name still block submission", () => {
  const bare = options({
    mode: "match",
    timeLimit: "10",
    startHand: "6",
    drawCount: "2",
    banlist: "10",
  });
  assert.equal(roomCodeTokens(bare).join(","), "M,TM10,ST6,DR2,LF10");
  const result = buildRoomCode(bare, "", "Neos-itfm", 105);
  assert.equal(result.password, "M,TM10,ST6,DR2,LF10#Neos-itfm");
  assert.deepEqual(result.issues, [
    { field: "password", kind: "tooLong", length: 29 },
  ]);
});

test("each choice emits at most one room-name code", () => {
  for (const [mode, token] of [
    ["single", undefined],
    ["match", "M"],
    ["tag", "T"],
  ] as const)
    assert.deepEqual(
      roomCodeTokens(options({ mode })).filter((value) =>
        ["M", "T"].includes(value),
      ),
      token ? [token] : [],
    );
  const pools = [
    ["default", undefined],
    ["ocgOnly", "OO"],
    ["tcgOnly", "TO"],
    ["ocgTcg", "OT"],
    ["simplifiedChinese", "SC"],
    ["custom", "DIY"],
    ["noUnique", "NU"],
  ] as const;
  for (const [cardPool, token] of pools)
    assert.deepEqual(
      roomCodeTokens(options({ cardPool })).filter((value) =>
        ["OO", "TO", "OT", "SC", "DIY", "NU"].includes(value),
      ),
      token ? [token] : [],
    );
});

test("all supported token families compose in a fixed order", () => {
  assert.deepEqual(
    roomCodeTokens(
      options({
        mode: "tag",
        cardPool: "tcgOnly",
        startLp: "16000",
        timeLimit: "90",
        timeUnit: "seconds",
        startHand: "8",
        drawCount: "2",
        banlist: "2",
        duelRule: "3",
        noCheckDeck: true,
        noShuffleDeck: true,
      }),
    ),
    ["T", "TO", "LP16000", "TM90", "ST8", "DR2", "LF2", "MR3", "NC", "NS"],
  );
  assert.deepEqual(roomCodeTokens(options({ banlist: "none" })).at(-1), "NF");
});

test("numeric ranges match the server clamps and the field widths", () => {
  assert.deepEqual(validateRoomCodeOptions(options({ startLp: "1" }), 105), []);
  assert.deepEqual(
    validateRoomCodeOptions(options({ startLp: "99999" }), 105),
    [],
  );
  for (const startLp of ["0", "100000", "1.5", "eight"])
    assert.notEqual(
      validateRoomCodeOptions(options({ startLp }), 105).length,
      0,
      startLp,
    );
  for (const startHand of ["1", "40"])
    assert.deepEqual(validateRoomCodeOptions(options({ startHand }), 105), []);
  for (const startHand of ["0", "41"])
    assert.notEqual(
      validateRoomCodeOptions(options({ startHand }), 105).length,
      0,
    );
  for (const drawCount of ["0", "35"])
    assert.deepEqual(validateRoomCodeOptions(options({ drawCount }), 105), []);
  for (const drawCount of ["-1", "36"])
    assert.notEqual(
      validateRoomCodeOptions(options({ drawCount }), 105).length,
      0,
    );
  for (const duelRule of ["default", "1", "5"])
    assert.deepEqual(validateRoomCodeOptions(options({ duelRule }), 105), []);
  for (const duelRule of ["0", "6"])
    assert.notEqual(
      validateRoomCodeOptions(options({ duelRule }), 105).length,
      0,
    );
});

test("turn time uses minutes below 60 and direct seconds otherwise", () => {
  assert.equal(roomCodeTimeToken(options({ timeLimit: "10" })), "TM10");
  assert.equal(roomCodeTimeToken(options({ timeLimit: "10" })), "TM10");
  assert.equal(
    roomCodeTimeToken(options({ timeLimit: "60", timeUnit: "seconds" })),
    "TM1",
  );
  assert.equal(
    roomCodeTimeToken(options({ timeLimit: "61", timeUnit: "seconds" })),
    "TM61",
  );
  assert.equal(roomCodeTimeToken(options({ timeLimit: "0" })), "TM0");
  assert.equal(roomCodeTimeSeconds(options({ timeLimit: "10" })), 600);
  assert.equal(roomCodeTimeSeconds(options({ timeLimit: "20" })), 999);
  assert.equal(
    roomCodeTimeSeconds(options({ timeLimit: "60", timeUnit: "seconds" })),
    60,
  );
  assert.equal(
    roomCodeTimeSeconds(options({ timeLimit: "999", timeUnit: "seconds" })),
    999,
  );
  assert.equal(roomCodeTimeSeconds(options({ timeLimit: "0" })), 0);
  assert.equal(roomCodeTimeSeconds(options()), null);
});

test("turn time rejects values the server cannot represent", () => {
  for (const timeLimit of ["1", "16", "60"])
    assert.deepEqual(validateRoomCodeOptions(options({ timeLimit }), 105), []);
  for (const timeLimit of ["61", "1000", "-1", "1.5"])
    assert.notEqual(
      validateRoomCodeOptions(options({ timeLimit }), 105).length,
      0,
      timeLimit,
    );
  for (const timeLimit of ["60", "61", "999", "0"])
    assert.deepEqual(
      validateRoomCodeOptions(options({ timeLimit, timeUnit: "seconds" }), 105),
      [],
    );
  for (const timeLimit of ["1", "59", "1000"])
    assert.notEqual(
      validateRoomCodeOptions(options({ timeLimit, timeUnit: "seconds" }), 105)
        .length,
      0,
      timeLimit,
    );
});

test("banlist choices stay within the loaded server list", () => {
  for (const banlist of ["default", "none", "1", "105"])
    assert.deepEqual(validateRoomCodeOptions(options({ banlist }), 105), []);
  for (const banlist of ["0", "106", "-1", "x"])
    assert.notEqual(
      validateRoomCodeOptions(options({ banlist }), 105).length,
      0,
    );
  assert.notEqual(
    validateRoomCodeOptions(options({ banlist: "1" }), 0).length,
    0,
  );
  assert.equal(roomCodeTokens(options({ banlist: "105" })).at(-1), "LF105");
});

test("a password over the 20-unit limit is reported with its actual length", () => {
  const name = "a".repeat(18);
  assert.deepEqual(buildRoomCode(options(), name, "Neos-xxxx", 105).issues, []);
  const tooLong = buildRoomCode(
    options({ mode: "match" }),
    name + "a",
    "Neos-xxxx",
    105,
  );
  assert.equal(tooLong.password, "M#" + name + "a");
  assert.deepEqual(tooLong.issues, [
    { field: "password", kind: "tooLong", length: 21 },
  ]);
});

test("a room name cannot inject another separator", () => {
  const result = buildRoomCode(options({ mode: "match" }), "a#b", "Neos", 105);
  assert.ok(result.issues.some((issue) => issue.kind === "hash"));
});

test("room code support follows the preset name, including both classic servers", () => {
  for (const name of ["koishi", "pre-release", "408", "1103"]) {
    assert.equal(supportsRoomCode(name), true);
    assert.equal(isClassicServer(name), name === "408" || name === "1103");
  }
  for (const name of [
    "mycard-custom",
    "mycard-athletic",
    "custom",
    undefined,
  ]) {
    assert.equal(supportsRoomCode(name), false);
    assert.equal(isClassicServer(name), false);
  }
});

test("classic rooms keep their format even if a modern draft has hidden values", () => {
  const draft = options({
    mode: "match",
    timeLimit: "10",
    startHand: "6",
    cardPool: "tcgOnly",
    banlist: "8",
    duelRule: "3",
  });
  assert.deepEqual(buildRoomCode(draft, "room", "fallback", 0, true), {
    password: "M,TM10,ST6#room",
    issues: [],
  });
  assert.equal(
    buildRoomCode(draft, "x", "fallback", 8).password,
    "M,TO,TM10,ST6,LF8,MR3#x",
  );
});
