import assert from "node:assert/strict";
import test from "node:test";

import { build } from "esbuild";
import type { CardMeta } from "../../src/api/cards.ts";
import type * as Relations from "../../src/api/relatedCards.ts";

// common.ts shares the app's protocol namespace and Vite path alias.
const bundle = await build({
  entryPoints: ["src/api/relatedCards.ts"],
  bundle: true,
  format: "esm",
  write: false,
});
const { indexRelatedCards }: typeof Relations = await import(
  "data:text/javascript;base64," +
    Buffer.from(bundle.outputFiles[0].contents).toString("base64")
);

const card = (
  id: number,
  name: string,
  desc = "",
  data: CardMeta["data"] = {},
): CardMeta => ({ id, data, text: { name, desc } });
const empty = new Map<number, string>();

test("both directions, repeated materials, release precedence, artwork and rule names", () => {
  const base = card(89631139, "青眼白龙", "", { setcode: 221 });
  const alt = card(89631140, "青眼白龙", "", { alias: base.id });
  const find = indexRelatedCards(
    [
      alt,
      base,
      card(23995346, "青眼究极龙", "「青眼白龙」＋「青眼白龙」＋「青眼白龙」", {
        setcode: 221,
      }),
      card(71039903, "太古的白石", "「青眼」怪兽"),
      card(79814787, "传说的白石", "把「青眼白龙」加入手卡。"),
      card(79814787, "同卡号", "「青眼白龙」"),
      card(9, "衍生物", "「青眼白龙」", { type: 0x4001 }),
      card(5405694, "混沌战士"),
      card(5405695, "混沌战士", "", { alias: 5405694 }),
      card(10, "仪式", "『混沌战士』"),
    ],
    new Map([[221, "青眼\tブルーアイズ"]]),
    empty,
  );
  assert.deepEqual(find(alt.id), find(base.id));
  assert.deepEqual(
    [...find(base.id).reasons],
    [
      [23995346, "NamedCards"],
      [79814787, "NamedCards"],
      [71039903, "SeriesCards"],
    ],
  );
  assert.equal(find(base.id).cards[1].text.name, "传说的白石");
  assert.deepEqual(
    [...find(23995346).reasons],
    [
      [base.id, "NamedCards"],
      [71039903, "SeriesCards"],
    ],
  );
  assert.deepEqual(
    find(71039903).cards.map((c) => c.id),
    [base.id, 23995346],
  );
  assert.deepEqual(
    find(10).cards.map((c) => c.id),
    [5405694, 5405695],
  );
  for (const id of [9, 404]) assert.deepEqual(find(id).cards, []);
});

test("signed 64-bit codes, synonyms and parent masks preserve the low word", () => {
  const member = card(1, "a", "", {
    setcodeExact: BigInt.asIntN(64, 0x8000000000003008n).toString(),
  });
  const find = indexRelatedCards(
    [
      member,
      card(2, "b", '"HERO"'),
      card(3, "c", "“E”"),
      card(4, "d", "「D」"),
    ],
    new Map([
      [8, "英雄/HERO"],
      [0x1008, "E"],
      [0x4008, "D"],
    ]),
    empty,
  );
  assert.deepEqual(
    find(1).cards.map((c) => c.id),
    [2, 3],
  );
  assert.deepEqual(find(2).cards, [member]);
  assert.deepEqual(find(4).cards, []);
});

test("localized conditions exclude non-monsters, tokens, Extra Deck cards and other races", () => {
  const monster = { type: 17, level: 3, race: 1 };
  for (const [race, text] of [
    ["战士", "①：从卡组把1只4星以下的战士族怪兽加入手卡。"],
    ["戦士族", "デッキからレベル４以下の戦士族モンスター１体を手札に加える。"],
    [
      "Warrior",
      "Add 1 Level 4 or lower Warrior monster from your Deck to your hand.",
    ],
  ]) {
    const spell = card(32807846, "增援", text);
    const avian = card(21844576, "羽翼侠", "", monster);
    const other = [2, 0x41, 0x2001, 0x4001, 0x800001, 0x4000001].map(
      (type, i) => card(i + 1, "x", "", { ...monster, type }),
    );
    const find = indexRelatedCards(
      [
        spell,
        avian,
        ...other,
        card(11, "high", "", { ...monster, level: 5 }),
        card(12, "wrong", "", { ...monster, race: 2 }),
        card(13, "boundary", "", { ...monster, level: 4 }),
      ],
      empty,
      new Map([[1, race]]),
    );
    assert.deepEqual(
      [...find(spell.id).reasons],
      [
        [avian.id, "ConditionCards"],
        [13, "ConditionCards"],
      ],
    );
    assert.deepEqual(find(avian.id).cards, [spell]);
  }
});

test("a restricted pool can contain two artworks without their base", () => {
  const a = card(101, "A", "", { alias: 100 });
  const b = card(102, "A", "", { alias: 100 });
  const support = card(200, "B", "「A」");
  const find = indexRelatedCards([a, b, support], empty, empty);
  assert.deepEqual(find(100).cards, []);
  assert.deepEqual(find(101).cards, [support]);
  assert.deepEqual(find(102).cards, [support]);
  assert.deepEqual(find(200).cards, [a]);
});

test("related series are mutual across parent and sibling masks", () => {
  const parent = card(1, "HERO", "", { setcode: 0x8 });
  const elemental = card(2, "Elemental", "", { setcode: 0x3008 });
  const destiny = card(3, "Destiny", "", { setcode: 0xc008 });
  const spell = card(4, "Support", '"Elemental HERO"');
  const find = indexRelatedCards(
    [parent, elemental, destiny, spell],
    new Map([[0x3008, "Elemental HERO"]]),
    empty,
  );
  assert.deepEqual(find(1).cards, [elemental, destiny]);
  assert.deepEqual(find(2).cards, [spell, parent, destiny]);
  assert.deepEqual(find(3).cards, [parent, elemental]);
  assert.deepEqual(find(4).cards, [elemental]);
});

test("slashes in localized series names survive alongside alternate labels", () => {
  for (const label of [
    "/爆裂体",
    "／バスター",
    "/Assault Mode",
    "D/D",
    "D/D/D",
  ]) {
    const member = card(1764972, "Member", "", { setcode: 0x104f });
    const support = card(93469007, "Support", `「${label}」`);
    const find = indexRelatedCards(
      [member, support, card(3, "Other", '"D"')],
      new Map([[0x104f, label]]),
      empty,
    );
    assert.deepEqual(find(member.id).cards, [support]);
    assert.deepEqual(find(support.id).cards, [member]);
    assert.deepEqual(find(3).cards, []);
  }
  const fusion = card(1, "Member", "", { setcode: 0x46 });
  const find = indexRelatedCards(
    [fusion, card(2, "A", '"Fusion"'), card(3, "B", '"Polymerization"')],
    new Map([[0x46, "Polymerization/Fusion"]]),
    empty,
  );
  assert.deepEqual(find(2).cards, [fusion]);
  assert.deepEqual(find(3).cards, [fusion]);
});

test("artwork aliases keep quoted labels in both directions even when translations differ", () => {
  const original = card(100, "Original", "", { setcode: 42 });
  const other = card(101, "Alternate", "", { alias: 100, setcode: 42 });
  const third = card(102, "Reprint", "", { alias: 100, setcode: 42 });
  const support = card(200, "Support", '"Reprint" and "Alternate"');
  const member = card(300, "Member", "", { setcode: 42 });
  for (const pool of [
    [other, original, third],
    [other, third],
  ]) {
    const find = indexRelatedCards([...pool, support, member], empty, empty);
    const representative = pool.includes(original) ? original : other;
    assert.deepEqual(find(support.id).cards, [representative]);
    assert.deepEqual(find(member.id).cards, [representative]);
    for (const source of pool) {
      assert.deepEqual(
        [...find(source.id).reasons],
        [
          [support.id, "NamedCards"],
          [member.id, "SeriesCards"],
        ],
      );
    }
  }
});

test("eligible artwork contributes descriptions and series to a single representative", () => {
  const base = card(100, "A", '"Material"');
  const variant = card(
    101,
    "A",
    '"Material" or "Other". Level 4 Warrior monster.',
    {
      alias: 100,
      setcode: 42,
    },
  );
  const material = card(200, "Material");
  const other = card(201, "Other");
  const member = card(300, "Member", "", { setcode: 42 });
  const warrior = card(400, "Warrior", "", { type: 17, level: 4, race: 1 });
  const rest = [material, other, member, warrior];
  const races = new Map([[1, "Warrior"]]);
  const find = indexRelatedCards([base, variant, ...rest], empty, races);
  assert.deepEqual(find(100), find(101));
  assert.deepEqual(find(100).cards, rest);
  for (const target of rest) assert.deepEqual(find(target.id).cards, [base]);
  const limited = indexRelatedCards([base, ...rest], empty, races);
  assert.deepEqual(limited(100).cards, [material]);
  assert.deepEqual(limited(variant.id).cards, []);
  assert.deepEqual(limited(400).cards, []);
});

test("Japanese mentions match the localized card and series punctuation widths", () => {
  const member = card(1426714, "Ｎｏ．４８ シャドー・リッチ", "", {
    setcode: 0x48,
  });
  const wall = card(847915, "ナンバーズ・ウォール", "「Ｎｏ．」");
  const name = card(1, "Material", "「Ｎｏ.４８ シャドー・リッチ」");
  const hero = card(9411399, "Ｄ－ＨＥＲＯ ディアボリックガイ", "", {
    setcode: 0xc008,
  });
  const spell = card(4008212, "Support", "「Ｄ－ＨＥＲＯ」");
  const find = indexRelatedCards(
    [member, wall, name, hero, spell],
    new Map([
      [0x48, "Ｎｏ."],
      [0xc008, "Ｄ-ＨＥＲＯ"],
    ]),
    empty,
  );
  assert.deepEqual(find(wall.id).cards, [member]);
  assert.deepEqual(find(member.id).cards, [name, wall]);
  assert.deepEqual(find(hero.id).cards, [spell]);
  assert.deepEqual(find(spell.id).cards, [hero]);
});
