import { expect, type Page, test } from "@playwright/test";

import { LIVE_E2E_ENABLED } from "../helpers/live";

async function pick(page: Page, testId: string, label: string) {
  await page.getByTestId(testId).click();
  await page.locator(".neos-select-item-option").filter({ hasText: label }).click();
}

test.describe("live advanced room options", () => {
  test.skip(
    !LIVE_E2E_ENABLED,
    "Set PLAYWRIGHT_LIVE=1 to run tests against the real ygopro server.",
  );

  for (const server of ["Koishi服", "超先行服"]) {
    test(`the selected room-name codes become the server room on ${server}`, async ({
      page,
    }, testInfo) => {
      testInfo.setTimeout(Number(process.env.LIVE_E2E_TIMEOUT ?? 180000));
      const suffix = Date.now().toString(36).slice(-5);
      await page.goto("/match", { waitUntil: "domcontentloaded" });
      await expect(page.getByTestId("match-mode-custom-room")).toBeVisible({
        timeout: 120000,
      });
      await page.getByTestId("match-mode-custom-room").click();
      if (server !== "Koishi服") await pick(page, "match-modal-server", server);
      await page.getByTestId("match-modal-player").fill(`neos-adv-${suffix}`);
      await page.getByTestId("match-advanced-toggle").click();
      await pick(page, "match-advanced-mode", "比赛模式");
      await page.getByTestId("match-advanced-time-limit").fill("10");
      await page.getByTestId("match-advanced-room-name").fill(`adv-${suffix}`);
      await expect(page.getByTestId("match-advanced-preview")).toHaveText(
        `M,TIME10#adv-${suffix}`,
      );
      await page.getByTestId("match-modal-join").click();
      await expect(page).toHaveURL(/\/waitroom/, { timeout: 60000 });
      const room = await page.evaluate(async () => {
        const { roomStore } = await import("/src/stores/index.ts");
        return { mode: roomStore.mode, timeLimit: roomStore.timeLimit };
      });
      expect(room).toEqual({ mode: 1, timeLimit: 600 });
      await page.close();
    });
  }
});
