import path from "node:path";

import { expect, test } from "@playwright/test";

import {
  chooseSelectableMainMonsterZone,
  clickCardAction,
  duelCard,
  expectCardIdleAction,
  expectMyTurn,
  expectNoIdleAction,
  getControllerOfHandCard,
  installOnlyLiveDeck,
  LIVE_E2E_ENABLED,
  readYdkDeck,
  startAiDuel,
  surrenderAndClosePage,
} from "../helpers/live";

const DECK = path.resolve(
  "tests/e2e/fixtures/live/decks/select-idle-cmd-basic.ydk",
);
const DECK_NAME = "E2E Select Idle Cmd Basic";
const POT_OF_GREED = 55144522;
const MYSTICAL_ELF = 15025844;
const JAR_OF_GREED = 83968380;

test.describe("live select_idle_cmd interaction", () => {
  test.skip(
    !LIVE_E2E_ENABLED,
    "Set PLAYWRIGHT_LIVE=1 to run tests against the real ygopro server.",
  );

  test("shuffles through the phase picker and summons from the resulting hand", async ({
    page,
  }, testInfo) => {
    testInfo.setTimeout(Number(process.env.LIVE_E2E_TIMEOUT ?? 180000));

    await installOnlyLiveDeck(page, await readYdkDeck(DECK, DECK_NAME));
    await startAiDuel(page, {
      mora: "paper",
      tp: "first",
    });
    await expectMyTurn(page, 30_000);

    const controller = await getControllerOfHandCard(page, MYSTICAL_ELF);

    const mysticalElf = duelCard(page, {
      code: MYSTICAL_ELF,
      zone: "HAND",
    }).first();
    const potOfGreed = duelCard(page, {
      code: POT_OF_GREED,
      zone: "HAND",
    }).first();
    const jarOfGreed = duelCard(page, {
      code: JAR_OF_GREED,
      zone: "HAND",
    }).first();

    await expectCardIdleAction(mysticalElf, "SUMMON", { source: "idle" });
    await expectCardIdleAction(mysticalElf, "MSET", { source: "idle" });
    await expectCardIdleAction(potOfGreed, "ACTIVATE", { source: "idle" });
    await expectCardIdleAction(jarOfGreed, "SSET", { source: "idle" });

    const hand = duelCard(page, { controller, zone: "HAND" });
    const counts = () =>
      hand.evaluateAll((cards) =>
        cards.map((card) => card.getAttribute("data-card-code")).sort(),
      );
    const before = await counts();
    await page.getByTestId("duel-phase-select").click();
    await page.getByRole("button", { name: "洗切手牌" }).click();
    await expect(hand.first()).toHaveAttribute("data-card-shuffling", "true");
    await expectMyTurn(page, 30_000);
    await expect(hand.first()).toHaveAttribute("data-card-shuffling", "false");
    expect(await counts()).toEqual(before);
    await expectCardIdleAction(potOfGreed, "ACTIVATE", { source: "idle" });
    await expectCardIdleAction(jarOfGreed, "SSET", { source: "idle" });

    await clickCardAction(page, mysticalElf, "summon");
    await chooseSelectableMainMonsterZone(page, {
      controller,
      sequence: 2,
    });

    await expect(
      duelCard(page, {
        code: MYSTICAL_ELF,
        zone: "MZONE",
        controller,
        sequence: 2,
      }),
    ).toBeVisible({ timeout: 60000 });
    await expectNoIdleAction(page, "SUMMON");

    await surrenderAndClosePage(page);
  });
});
