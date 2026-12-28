import { expect, test } from "@playwright/test";

import { LIVE_E2E_ENABLED } from "../helpers/live";
import { prepare1103 } from "../helpers/live1103";
import { mockLobbyResources } from "../helpers/lobbyResources";

test.skip(!LIVE_E2E_ENABLED, "Requires live classic servers.");

for (const [name, address, lflist, seconds] of [
  ["408", "wss://koishi.momobako.com:1408/", 1903781364, 240],
  ["1103", "wss://ws.ocg1103nexus.com/neos", 1944862801, 180],
] as const) {
  for (const advanced of [false, true]) {
    test(`live ${name} confirms ${
      advanced ? "match and ten minutes" : "plain room defaults"
    } from home`, async ({ page, context }) => {
      test.setTimeout(120000);
      await mockLobbyResources(page);
      if (name === "1103") await prepare1103(context);
      await page.goto("/", { waitUntil: "domcontentloaded" });
      await page.getByTestId("start-classic").click();
      await page.getByTestId("classic-" + name).click();
      await expect(page.getByTestId("match-modal-server-address")).toHaveValue(
        address,
      );
      const room = "nr" + Date.now().toString(36);
      const password = page.getByTestId("match-modal-password");
      await page.getByTestId("match-modal-player").fill("neos-" + name);
      await password.fill(room);
      if (advanced) {
        await page.getByTestId("match-advanced-toggle").click();
        await page.getByTestId("match-advanced-mode").click();
        await page
          .locator(".neos-select-item-option")
          .filter({ hasText: "比赛模式" })
          .click();
        await page.getByTestId("match-advanced-time-limit").fill("10");
      }
      await expect(password).toHaveValue(advanced ? "M,TM10#" + room : room);
      await page.getByTestId("match-modal-join").click();
      await expect(page).toHaveURL(/\/waitroom/, { timeout: 45000 });
      const reply = await page.evaluate(async () => {
        const { roomStore } = await import("/src/stores/index.ts");
        return {
          mode: roomStore.mode,
          timeLimit: roomStore.timeLimit,
          lflist: roomStore.lflist,
        };
      });
      expect(reply).toEqual({
        mode: advanced ? 1 : 0,
        timeLimit: advanced ? 600 : seconds,
        lflist,
      });
    });
  }
}
