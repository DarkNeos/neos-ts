import { expect, test } from "@playwright/test";

import {
  completeDuelStartSelections,
  createCustomRoom,
  expectDuelStarted,
  LIVE_E2E_ENABLED,
  surrenderAndClosePage,
} from "../helpers/live";
import { mockLobbyResources } from "../helpers/lobbyResources";

test("two new players can ready all starter decks under the standard Koishi rules", async ({
  browser,
  page: host,
}) => {
  test.skip(!LIVE_E2E_ENABLED);
  test.setTimeout(180000);
  const guest = await browser.newPage({
    baseURL: process.env.PLAYWRIGHT_BASE_URL,
  });
  const suffix = Date.now().toString(36).slice(-6);
  // A bare room code retains the server's deck check. The usual NC test rooms bypass it.
  const roomPassword = "starter" + suffix;
  try {
    for (const [i, page] of [host, guest].entries()) {
      await mockLobbyResources(page);
      await page.route("**/ygopro-images-*/**", (route) => route.abort());
      await createCustomRoom(page, {
        playerName: "Neos" + i + suffix,
        roomPassword,
      });
      await expect(page.getByTestId("waitroom-deck-select")).toContainText(
        "Drytron",
      );
    }
    const toggle = host.getByTestId("waitroom-ready-toggle");
    const remote = guest.getByTestId("waitroom-player-op");
    await expect(remote).toHaveAttribute("data-player-name", "Neos0" + suffix);
    for (const name of ["Drytron", "Hero", "Sky Striker Ace"]) {
      if (name !== "Drytron") {
        await toggle.click();
        await expect(remote).toHaveAttribute("data-player-ready", "false");
        await host.getByTestId("waitroom-deck-select").click();
        await host.locator(`.neos-select-item-option[title="${name}"]`).click();
        await expect(host.getByTestId("waitroom-deck-select")).toContainText(
          name,
        );
      }
      await toggle.click();
      await expect(toggle).toHaveAttribute("data-player-ready", "true");
      await expect(remote).toHaveAttribute("data-player-ready", "true");
    }
    await guest.getByTestId("waitroom-ready-toggle").click();
    await expect(host.getByTestId("waitroom-start")).toBeEnabled();
    await host.screenshot({ path: test.info().outputPath("ready.png") });
    await host.getByTestId("waitroom-start").click();
    await Promise.all([
      completeDuelStartSelections(host, { mora: "rock", tp: "first" }),
      completeDuelStartSelections(guest, { mora: "scissors", tp: "second" }),
    ]);
    await Promise.all([expectDuelStarted(host), expectDuelStarted(guest)]);
    await host.screenshot({ path: test.info().outputPath("duel.png") });
    await surrenderAndClosePage(host);
  } finally {
    await guest.close();
  }
});
