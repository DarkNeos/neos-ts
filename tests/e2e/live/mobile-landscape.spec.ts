import path from "node:path";
import { expect, test } from "@playwright/test";
import {
  duelCard,
  installOnlyLiveDeck,
  LIVE_E2E_ENABLED,
  readYdkDeck,
  startAiDuel,
  surrenderAndClosePage,
} from "../helpers/live";

test.use({ hasTouch: true, isMobile: true });

for (const entry of ["landscape", "rotate"] as const) {
  test(`touch duel summons, chooses a zone and ends the turn (${entry})`, async ({
    page,
  }, info) => {
    test.skip(!LIVE_E2E_ENABLED, "Requires the AI duel server.");
    test.setTimeout(180_000);
    const viewport = info.project.use.isMobile
      ? page.viewportSize()!
      : { width: 844, height: 330 };
    await page.setViewportSize(
      entry === "landscape"
        ? viewport
        : { width: viewport.height, height: viewport.width },
    );
    await installOnlyLiveDeck(
      page,
      await readYdkDeck(
        path.resolve("tests/e2e/fixtures/live/decks/select-place.ydk"),
        "Landscape test",
      ),
    );
    await startAiDuel(page);
    try {
      if (entry === "rotate") await page.setViewportSize(viewport);
      await expect
        .poll(() =>
          page
            .locator("html")
            .evaluate((el) => el.hasAttribute("data-duel-landscape")),
        )
        .toBe(viewport.height <= 600);
      const elf = duelCard(page, { code: 15025844, zone: "HAND" }).first();
      await expect(elf).toHaveAttribute("data-card-idle-actions", /SUMMON/);
      await page.screenshot({ path: info.outputPath("live-board.png") });
      await elf.tap();
      await page.getByTestId("duel-action-summon").tap();
      await page
        .locator(
          '[data-testid="duel-zone"][data-zone="MZONE"][data-sequence="2"][data-place-selectable="true"]',
        )
        .tap();
      await expect(
        duelCard(page, { code: 15025844, zone: "MZONE", sequence: 2 }),
      ).toBeVisible();
      const turn = page.getByTestId("duel-phase-turn");
      const currentTurn = Number((await turn.innerText()).replace("TURN ", ""));
      await page.getByTestId("duel-phase-select").tap();
      await page.getByTestId("duel-phase-end").tap();
      await expect(turn).toHaveText(`TURN ${currentTurn + 1}`, {
        timeout: 30000,
      });
    } finally {
      await surrenderAndClosePage(page);
    }
  });
}
