import { expect, type Page, test } from "@playwright/test";

import { expectCardDepth, expectCardFace } from "./helpers/card-geometry";
import {
  advanceReplayTo,
  buildReplayRecord,
  pauseReplay,
  ReplayAdvanceFlag,
  uploadReplay,
  writeReplayFixture,
} from "./helpers/replay";

const MSG_START = 4;
const MSG_WIN = 5;
const MSG_UPDATE_CARD = 7;
const MSG_MOVE = 50;
const MSG_SWAP = 55;

const LOCATION_NONE = 0x00;
const LOCATION_MZONE = 0x04;
const POSITION_FACEUP_ATTACK = 0x01;

const MYSTICAL_ELF = 15025844;
const DARK_MAGICIAN = 46986414;
const BLUE_EYES_WHITE_DRAGON = 89631139;

test("replay handles raw ocgcore move, update-card, and swap messages", async ({
  page,
}, testInfo) => {
  testInfo.setTimeout(120000);

  const replayPath = await writeReplayFixture(
    testInfo,
    "msg-regression.yrp3d",
    buildMsgRegressionReplay(),
  );

  await uploadReplay(page, replayPath);
  await pauseReplay(page);

  await advanceReplayTo(page, ReplayAdvanceFlag.MOVE);
  await expectDuelCard(page, {
    code: MYSTICAL_ELF,
    zone: "MZONE",
    sequence: 2,
  });

  await advanceReplayTo(page, ReplayAdvanceFlag.UPDATE_DATA);
  await expectDuelCard(page, {
    code: DARK_MAGICIAN,
    zone: "MZONE",
    sequence: 2,
  });

  await advanceReplayTo(page, ReplayAdvanceFlag.MOVE);
  await expectDuelCard(page, {
    code: BLUE_EYES_WHITE_DRAGON,
    zone: "MZONE",
    sequence: 4,
  });

  await advanceReplayTo(page, ReplayAdvanceFlag.SWAP);
  await expectDuelCard(page, {
    code: DARK_MAGICIAN,
    zone: "MZONE",
    sequence: 4,
  });
  await expectDuelCard(page, {
    code: BLUE_EYES_WHITE_DRAGON,
    zone: "MZONE",
    sequence: 2,
  });

  await advanceReplayTo(page, ReplayAdvanceFlag.MOVE);
  await expect(
    duelCard(page, {
      code: BLUE_EYES_WHITE_DRAGON,
      zone: "MZONE",
      sequence: 2,
    }),
  ).toHaveCount(0);
  await expectDuelCard(page, {
    code: DARK_MAGICIAN,
    zone: "MZONE",
    sequence: 4,
  });

  await advanceReplayTo(page, ReplayAdvanceFlag.WIN);
  await expect(page.getByText(/Win|Defeated/)).toBeVisible();
});

function buildMsgRegressionReplay() {
  return concatUint8Arrays([
    buildReplayRecord(MSG_START, buildStartData()),
    buildReplayRecord(
      MSG_MOVE,
      buildMoveData({
        code: MYSTICAL_ELF,
        from: cardLocation(0, LOCATION_NONE, 0, 0),
        to: cardLocation(0, LOCATION_MZONE, 2, POSITION_FACEUP_ATTACK),
        reason: 0,
      }),
    ),
    buildReplayRecord(
      MSG_UPDATE_CARD,
      buildUpdateCardCodeData({
        player: 0,
        location: LOCATION_MZONE,
        sequence: 2,
        code: DARK_MAGICIAN,
      }),
    ),
    buildReplayRecord(
      MSG_MOVE,
      buildMoveData({
        code: BLUE_EYES_WHITE_DRAGON,
        from: cardLocation(0, LOCATION_NONE, 0, 0),
        to: cardLocation(0, LOCATION_MZONE, 4, POSITION_FACEUP_ATTACK),
        reason: 0,
      }),
    ),
    buildReplayRecord(
      MSG_SWAP,
      buildSwapData({
        code1: DARK_MAGICIAN,
        location1: cardLocation(0, LOCATION_MZONE, 2, POSITION_FACEUP_ATTACK),
        code2: BLUE_EYES_WHITE_DRAGON,
        location2: cardLocation(0, LOCATION_MZONE, 4, POSITION_FACEUP_ATTACK),
      }),
    ),
    buildReplayRecord(
      MSG_MOVE,
      buildMoveData({
        code: BLUE_EYES_WHITE_DRAGON,
        from: cardLocation(0, LOCATION_MZONE, 2, POSITION_FACEUP_ATTACK),
        to: cardLocation(0, LOCATION_NONE, 0, 0),
        reason: 0,
      }),
    ),
    buildReplayRecord(MSG_WIN, new Uint8Array([0, 0])),
  ]);
}

function buildStartData() {
  const data = new Uint8Array(17);
  const view = new DataView(data.buffer);

  view.setUint8(0, 0);
  view.setInt32(1, 8000, true);
  view.setInt32(5, 8000, true);
  view.setInt16(9, 0, true);
  view.setInt16(11, 0, true);
  view.setInt16(13, 0, true);
  view.setInt16(15, 0, true);

  return data;
}

function buildMoveData(options: {
  code: number;
  from: Uint8Array;
  to: Uint8Array;
  reason: number;
}) {
  const data = new Uint8Array(16);
  const view = new DataView(data.buffer);

  view.setUint32(0, options.code, true);
  data.set(options.from, 4);
  data.set(options.to, 8);
  view.setUint32(12, options.reason, true);

  return data;
}

function buildSwapData(options: {
  code1: number;
  location1: Uint8Array;
  code2: number;
  location2: Uint8Array;
}) {
  const data = new Uint8Array(16);
  const view = new DataView(data.buffer);

  view.setUint32(0, options.code1, true);
  data.set(options.location1, 4);
  view.setUint32(8, options.code2, true);
  data.set(options.location2, 12);

  return data;
}

function buildUpdateCardCodeData(options: {
  player: number;
  location: number;
  sequence: number;
  code: number;
}) {
  const data = new Uint8Array(15);
  const view = new DataView(data.buffer);

  view.setUint8(0, options.player);
  view.setUint8(1, options.location);
  view.setUint8(2, options.sequence);
  view.setUint32(3, 12, true);
  view.setUint32(7, 0x01, true);
  view.setUint32(11, options.code, true);

  return data;
}

function cardLocation(
  controller: number,
  location: number,
  sequence: number,
  position: number,
) {
  return new Uint8Array([controller, location, sequence, position]);
}

function expectDuelCard(
  page: Page,
  filters: {
    code: number;
    zone: string;
    sequence: number;
  },
) {
  return expect(duelCard(page, filters)).toBeVisible({ timeout: 30000 });
}

function duelCard(
  page: Page,
  filters: {
    code: number;
    zone: string;
    sequence: number;
  },
) {
  return page.locator(
    [
      '[data-testid="duel-card"]',
      `[data-card-code="${filters.code}"]`,
      `[data-card-zone="${filters.zone}"]`,
      `[data-card-sequence="${filters.sequence}"]`,
    ].join(""),
  );
}

function concatUint8Arrays(arrays: Uint8Array[]) {
  const data = new Uint8Array(
    arrays.reduce((total, array) => total + array.byteLength, 0),
  );
  let offset = 0;

  for (const array of arrays) {
    data.set(array, offset);
    offset += array.byteLength;
  }

  return data;
}

test("separated set cards cross under cover even when the slots stay put", async ({
  page,
}, info) => {
  const slots = [0, 2].map((sequence) => cardLocation(1, 8, sequence, 10));
  const records = [
    buildReplayRecord(MSG_START, buildStartData()),
    ...slots.map((to, i) =>
      buildReplayRecord(
        MSG_MOVE,
        buildMoveData({
          code: i ? MYSTICAL_ELF : DARK_MAGICIAN,
          from: cardLocation(1, 0, 0, 0),
          to,
          reason: 0,
        }),
      ),
    ),
    buildReplayRecord(
      36,
      Uint8Array.of(8, 2, ...slots[0], ...slots[1], ...new Uint8Array(8)),
    ),
    buildReplayRecord(MSG_WIN, Uint8Array.of(0, 0)),
  ];
  await uploadReplay(
    page,
    await writeReplayFixture(
      info,
      "shuffle-set.yrp3d",
      concatUint8Arrays(records),
    ),
  );
  await pauseReplay(page);
  const rewind = () =>
    page.evaluate(async () => {
      const { replayStore } = await import("/src/stores/index.ts");
      return replayStore.seek(2);
    });
  expect(await rewind()).toBe(true);
  const cards = page.locator(
    '[data-testid="duel-card"][data-card-zone="SZONE"]',
  );
  const positions = () =>
    cards.evaluateAll((els) => els.map((el) => el.style.transform));
  const initial = await positions();
  expect(initial).toHaveLength(2);
  const sampling = cards.evaluateAll(async ([a, b]) => {
    const x = (el: Element) => new DOMMatrix(getComputedStyle(el).transform).e;
    const gaps: number[] = [];
    const start = performance.now();
    while (performance.now() - start < 5000) {
      await new Promise(requestAnimationFrame);
      if (![a, b].every((el) => el.dataset.cardShuffling === "true")) {
        if (gaps.length) break;
        continue;
      }
      for (const el of [a, b]) {
        const surface = el.querySelector('[class*="img-wrap"]')!;
        if (
          new DOMMatrix(getComputedStyle(surface).transform).m33 > -0.99 ||
          el.querySelector('[data-testid="duel-set-card-preview"]')
        )
          throw new Error("Exposed a face during the cut");
      }
      gaps.push(x(a) - x(b));
    }
    return gaps;
  });
  await advanceReplayTo(page, ReplayAdvanceFlag.SHUFFLE_SET_CARD);
  const gaps = await sampling;
  const gather = gaps.findIndex((dx) => Math.abs(dx) < 20);
  expect(gather).toBeGreaterThanOrEqual(0);
  expect(Math.min(...gaps.slice(gather))).toBeLessThan(-70);
  expect(Math.max(...gaps.slice(gather))).toBeGreaterThan(70);
  await expect(page.getByTestId("replay-advance")).toBeEnabled();
  expect(await positions()).toEqual(initial);
  await expect(
    cards.locator('[data-testid="duel-set-card-preview"]'),
  ).toHaveCount(0);

  expect(await rewind()).toBe(true);
  await advanceReplayTo(page, ReplayAdvanceFlag.SHUFFLE_SET_CARD);
  await expect(cards.first()).toHaveAttribute("data-card-shuffling", "true");
  expect(await rewind()).toBe(true);
  expect(await positions()).toEqual(initial);
  await expect(cards.getByTestId("duel-set-card-preview")).toHaveCount(2);
});

test("shuffle-set swaps hosts while keeping each material stack attached", async ({
  page,
}, testInfo) => {
  const records = [buildReplayRecord(MSG_START, buildStartData())];
  for (const [slot, code, material] of [
    [0, MYSTICAL_ELF, DARK_MAGICIAN],
    [1, BLUE_EYES_WHITE_DRAGON, MYSTICAL_ELF],
  ]) {
    records.push(
      buildReplayRecord(
        MSG_MOVE,
        buildMoveData({
          code,
          from: cardLocation(0, 0, 0, 0),
          to: cardLocation(0, 4, slot, 8),
          reason: 0,
        }),
      ),
    );
    // QUERY_OVERLAY_CARD publishes one material on this host.
    const query = Uint8Array.of(
      0,
      4,
      slot,
      16,
      0,
      0,
      0,
      0,
      0,
      1,
      0,
      1,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
    );
    new DataView(query.buffer).setUint32(15, material, true);
    records.push(buildReplayRecord(MSG_UPDATE_CARD, query));
  }
  records.push(
    buildReplayRecord(
      36,
      Uint8Array.of(4, 2, 0, 4, 0, 8, 0, 4, 1, 8, 0, 4, 1, 8, 0, 4, 0, 8),
    ),
    buildReplayRecord(MSG_WIN, Uint8Array.of(0, 0)),
  );
  await uploadReplay(
    page,
    await writeReplayFixture(
      testInfo,
      "shuffle-materials.yrp3d",
      concatUint8Arrays(records),
    ),
  );
  await pauseReplay(page);
  await advanceReplayTo(page, ReplayAdvanceFlag.UPDATE_DATA);
  await advanceReplayTo(page, ReplayAdvanceFlag.UPDATE_DATA);
  await expect(page.getByTestId("replay-advance")).toBeEnabled();
  const hosts = page.locator(
    '[data-card-zone="MZONE"][data-card-is-overlay="false"]',
  );
  const first = await hosts
    .locator('xpath=self::*[@data-card-sequence="0"]')
    .getAttribute("data-card-uuid");
  const second = await hosts
    .locator('xpath=self::*[@data-card-sequence="1"]')
    .getAttribute("data-card-uuid");
  // A new host can still be landing when its material query is acknowledged.
  await expectCardFace(hosts.last(), false);
  await expectCardDepth(hosts.last(), 0);
  const positions = () =>
    hosts.evaluateAll((cards) =>
      cards.map((el) => new DOMMatrix(getComputedStyle(el).transform).e),
    );
  const original = await positions();
  await advanceReplayTo(page, ReplayAdvanceFlag.SHUFFLE_SET_CARD);
  await expect(page.getByTestId("replay-advance")).toBeEnabled();
  expect(await positions()).toEqual(original.reverse());
  for (const [id, material, pos] of [
    [first, DARK_MAGICIAN, 1],
    [second, MYSTICAL_ELF, 0],
  ] as const) {
    const host = page.locator(`[data-card-uuid="${id}"]`);
    await expect(host).toHaveAttribute("data-card-sequence", String(pos));
    await expect(host).toHaveAttribute("data-card-code", "0");
    await expect(
      page.locator(
        `[data-card-is-overlay="true"][data-card-code="${material}"]`,
      ),
    ).toHaveAttribute("data-card-sequence", String(pos));
  }
});
