import path from "node:path";

import { expect, test } from "@playwright/test";

import {
  endCurrentTurn,
  expectChainMarker,
  expectMyTurn,
  duelCard,
  getControllerOfHandCard,
  installOnlyLiveDeck,
  LIVE_E2E_ENABLED,
  readYdkDeck,
  selectFieldChainCard,
  setHandCardToSpellTrapZone,
  startAiDuel,
  surrenderAndClosePage,
} from "../helpers/live";

const DECK = path.resolve(
  "tests/e2e/fixtures/live/decks/select-chain-free-chain-traps.ydk",
);
const DECK_NAME = "E2E Select Chain Free Chain Traps";
const JAR_OF_GREED = 83968380;

test.describe("live select_chain interaction", () => {
  test.skip(
    !LIVE_E2E_ENABLED,
    "Set PLAYWRIGHT_LIVE=1 to run tests against the real ygopro server.",
  );

  for (const sequence of [3, 1]) {
    test(`activates the set Jar of Greed in slot ${sequence}`, async ({
      page,
    }, info) => {
      info.setTimeout(Number(process.env.LIVE_E2E_TIMEOUT ?? 240000));
      await installOnlyLiveDeck(page, await readYdkDeck(DECK, DECK_NAME));
      await startAiDuel(page, {
        chainSetting: "available",
        mora: "paper",
        tp: "first",
      });
      await expectMyTurn(page);
      const controller = await getControllerOfHandCard(page, JAR_OF_GREED);
      for (const slot of [1, 3])
        await setHandCardToSpellTrapZone(page, JAR_OF_GREED, {
          sequence: slot,
        });
      // The set animation can finish before the next idle command arrives.
      await expect(page.getByTestId("duel-phase-select")).toHaveAttribute(
        "data-available-phases",
        /end/,
      );
      await endCurrentTurn(page);

      const slot = (n: number) =>
        duelCard(page, { controller, zone: "SZONE", sequence: n });
      const other = sequence === 1 ? 3 : 1;
      for (const n of [1, 3])
        await expect(slot(n)).toHaveAttribute("data-card-selectable", "true", {
          timeout: 60000,
        });
      await selectFieldChainCard(page, JAR_OF_GREED, sequence);
      await expect(slot(sequence)).toHaveAttribute(
        "data-card-focusing",
        "true",
      );
      await expectChainMarker(page, {
        index: 1,
        controller,
        zone: "SZONE",
        sequence,
      });
      await expect(slot(other)).toHaveAttribute(
        "data-card-position",
        /FACEDOWN/,
      );
      await page.screenshot({
        path: info.outputPath(`chain-slot-${sequence}.png`),
      });
      await selectFieldChainCard(page, JAR_OF_GREED, other);
      await expectChainMarker(page, {
        index: 2,
        controller,
        zone: "SZONE",
        sequence: other,
      });
      await expect(
        duelCard(page, { controller, code: JAR_OF_GREED, zone: "GRAVE" }),
      ).toHaveCount(2, { timeout: 60000 });
      await surrenderAndClosePage(page);
    });
  }
});
