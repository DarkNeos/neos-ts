import { expect, test } from "@playwright/test";
import {
  activateHandCard,
  duelCard,
  expectMyTurn,
  installOnlyLiveDeck,
  LIVE_E2E_ENABLED,
  normalSummonToMainMonsterZone,
  selectCardsIfRequested,
  startAiDuel,
  surrenderAndClosePage,
} from "../helpers/live";

test("searching with Reinforcement of the Army cuts only the searching deck", async ({
  page,
}, info) => {
  test.skip(!LIVE_E2E_ENABLED);
  info.setTimeout(180000);
  const search = 32807846;
  const warrior = 91152256;
  const main = [search, ...Array(12).fill(10000), warrior, 2460565, warrior];
  await installOnlyLiveDeck(page, {
    deckName: "Deck cut",
    main,
    extra: [],
    side: [],
  });
  await startAiDuel(page, { tp: "first" });
  await expectMyTurn(page, 15000);
  const controller = await duelCard(page, { zone: "HAND", code: search })
    .first()
    .getAttribute("data-card-controller");
  const deck = duelCard(page, { zone: "DECK", controller: controller! });
  const other = page.locator(
    `[data-testid="duel-card"][data-card-zone="DECK"]:not([data-card-controller="${controller}"])`,
  );
  const poses = () =>
    other.evaluateAll((cards) => cards.map((c) => c.getAttribute("style")));
  const before = await poses();
  expect(before.length).toBeGreaterThan(0);
  const remaining = (await deck.count()) - 1;
  await activateHandCard(page, search);
  expect(await selectCardsIfRequested(page, [warrior], 15000)).toBe(true);
  const moving = deck.and(page.locator('[data-card-shuffling="true"]'));
  // Check all three packets in the same animation frame.
  await page.waitForFunction(
    ({ controller, remaining }) => {
      const cards = document.querySelectorAll(
        `[data-testid="duel-card"][data-card-controller="${controller}"][data-card-zone="DECK"][data-card-shuffling="true"]`,
      );
      if (cards.length !== remaining) return false;
      const centers: DOMMatrix[] = [];
      for (const card of cards) {
        const point = new DOMMatrix(getComputedStyle(card).transform);
        if (
          centers.every(({ e, f }) => Math.hypot(point.e - e, point.f - f) > 20)
        )
          centers.push(point);
      }
      return centers.length === 3;
    },
    { controller, remaining },
  );
  expect(
    await moving.evaluateAll(
      (cards) =>
        cards.length > 0 &&
        cards.every(
          (c) =>
            c.getAttribute("data-card-code") === "0" &&
            c.getAttribute("data-card-position") === "FACEDOWN_DEFENSE" &&
            new DOMMatrix(
              getComputedStyle(
                c.querySelector('[class*="img-wrap"]')!,
              ).transform,
            ).m33 < -0.99,
        ),
    ),
  ).toBe(true);
  expect(await poses()).toEqual(before);
  await info.attach("cut", {
    body: await page.screenshot(),
    contentType: "image/png",
  });
  await expect(moving).toHaveCount(0);
  await expect(deck).toHaveCount(remaining);
  await normalSummonToMainMonsterZone(page, { cardCode: warrior, sequence: 2 });
  await surrenderAndClosePage(page);
});
