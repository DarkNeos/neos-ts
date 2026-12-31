import { expect, type Page, type Route, test } from "@playwright/test";

import {
  chooseRockPaperScissors,
  chooseTurnPlayer,
  createCustomRoom,
  expectDuelStarted,
  expectMyTurn,
  installOnlyLiveDeck,
  LIVE_E2E_ENABLED,
  readyAndStartDuel,
} from "../helpers/live";
import { mockLobbyResources } from "../helpers/lobbyResources";

async function join(page: Page, playerName: string, roomPassword: string) {
  await mockLobbyResources(page);
  await installOnlyLiveDeck(page, {
    deckName: "Opening",
    main: Array(40).fill(89631139),
    extra: [],
    side: [],
  });
  await createCustomRoom(page, { playerName, roomPassword });
}

for (const scenario of ["normal", "slow", "failed"]) {
  test(`two players start a duel with a ${scenario} portrait route`, async ({
    browser,
    baseURL,
    page: guest,
  }, info) => {
    test.skip(!LIVE_E2E_ENABLED);
    test.setTimeout(180_000);
    const host = await browser.newPage({
      baseURL,
      hasTouch: true,
      isMobile: true,
      viewport: { width: 390, height: 844 },
    });
    const shot = (page: Page, name: string) =>
      page.screenshot({ path: info.outputPath(name + ".png") });
    // Koishi can resume an interrupted duel by player name across rooms.
    const suffix = Date.now().toString(36);
    const room = "NC#" + suffix;
    const board = Promise.withResolvers<Route>();
    if (scenario !== "normal")
      await host.route("**/Duel/Main.tsx*", (route) => board.resolve(route));
    try {
      await join(host, "Host" + suffix, room);
      await join(guest, "Guest" + suffix, room);
      await guest.getByTestId("waitroom-ready-toggle").click();
      await readyAndStartDuel(host);
      await Promise.all([
        chooseRockPaperScissors(host, "rock"),
        chooseRockPaperScissors(guest, "scissors"),
      ]);
      await expect(host.getByTestId("waitroom-tp-first")).toBeVisible();
      await expect(host.getByTestId("waitroom-tp-second")).toBeVisible();
      await expect(guest.getByTestId("waitroom-tp-first")).toBeHidden();
      await shot(host, "turn-choice");
      // Loading can overlap the choice, but cannot replace it.
      const route = scenario === "normal" ? undefined : await board.promise;
      await chooseTurnPlayer(host, "first");

      if (route) {
        const loading = host.getByTestId("duel-loading");
        await expect(loading).toHaveText("正在加载决斗资源");
        await expect(host.getByTestId("waitroom-start")).toBeHidden();
        await expect(loading).toBeVisible();
        await expect(host).toHaveURL(/\/waitroom$/);
        await expect(guest.getByTestId("duel-phase-select")).toHaveAttribute(
          "data-current-phase",
          "main1",
        );
        await shot(host, "loading");
        if (scenario === "failed") {
          await route.abort();
          const failure = host.getByRole("alert");
          await expect(failure).toContainText("决斗场加载失败");
          await expect(failure.locator("code")).toBeVisible();
          await expect(host).toHaveURL(/\/duel$/);
          await shot(host, "failed");
          await failure.getByRole("link", { name: "返回大厅" }).click();
          await expect(
            host.getByTestId("match-mode-custom-room"),
          ).toBeVisible();
          return;
        }
        // The former slow-load timer must not expand the status into a panel.
        await host.waitForTimeout(8500);
        await expect(loading).toHaveText("正在加载决斗资源");
        await shot(host, "slow");
        await route.continue();
      }

      for (const page of [host, guest]) {
        await expectDuelStarted(page);
        await expect(page.getByTestId("duel-phase-turn")).toHaveText("TURN 1");
        await expect(page.getByTestId("duel-phase-select")).toHaveAttribute(
          "data-current-phase",
          "main1",
        );
      }
      await expectMyTurn(host);
      await expect(guest.getByTestId("duel-phase-select")).toBeDisabled();
      await shot(host, "opening");
      await host.getByTestId("duel-phase-select").tap();
      await host.getByTestId("duel-phase-end").tap();
      await expectMyTurn(guest, 30_000);
      for (const page of [host, guest])
        await expect(page.getByTestId("duel-phase-turn")).toHaveText("TURN 2");
      await shot(guest, "next-turn");
      await guest.getByTestId("duel-surrender").click();
      await guest.getByTestId("duel-surrender-confirm").last().click();
      await expect(host.getByTestId("duel-end-modal")).toBeVisible();
    } finally {
      await host.close();
    }
  });
}
