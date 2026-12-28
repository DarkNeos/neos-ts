import path from "node:path";
import { expect, test } from "@playwright/test";

import { returningDeckEditor } from "./helpers/deckTour";
import { pauseReplay, uploadReplay } from "./helpers/replay";

for (const viewport of [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
]) {
  test.describe(`replay controls at ${viewport.width}px`, () => {
    test.use({ viewport, isMobile: viewport.width < 500 });
    test("opens and dismisses every lobby tool and enters deck training settings", async ({
      page,
    }, info) => {
      await returningDeckEditor({ page });
      // Return from SSO with a fixture identity, then exercise the public route and its portals.
      const identity = Buffer.from(
        "id=12345&external_id=12345&username=duel-ui-test&name=Preview",
      ).toString("base64");
      await page.route("**/api/mdpro3/**", (route) =>
        route.fulfill({ json: { code: 0, data: { records: [], total: 0 } } }),
      );
      await page.goto("/match/?sso=" + encodeURIComponent(identity));
      for (const id of [
        "mc-custom-room",
        "watch",
        "single-player",
        "custom-room",
        "replay",
        "appearance",
      ]) {
        await page.getByTestId("match-mode-" + id).click();
        const dialog = page.getByRole("dialog");
        await expect(dialog).toBeInViewport({ ratio: 1 });
        await dialog.getByRole("button", { name: "关闭" }).click();
        await expect(dialog).toBeHidden();
      }
      await page.getByRole("button", { name: /卡组编辑/ }).click();
      await expect(page).toHaveURL(/\/build/);
      const headings = page.getByTestId("deck-zone").getByRole("heading");
      await expect(headings).toHaveCount(3);
      for (const heading of await headings.all()) {
        const inset = await heading.evaluate(
          (el) =>
            el.firstElementChild!.getBoundingClientRect().left -
            el.getBoundingClientRect().left,
        );
        expect(Math.abs(inset)).toBeLessThan(1);
      }
      await page.getByTestId("deck-start-training").click();
      const training = page.getByRole("dialog");
      await expect(training.getByTestId("training-hand-size")).toBeVisible();
      await expect(training.getByRole("alert")).toHaveCSS(
        "background-color",
        "rgb(25, 51, 76)",
      );
      await page.screenshot({ path: info.outputPath("training.png") });
      await training.getByRole("button", { name: "关闭" }).click();
      await expect(training).toBeHidden();
    });
    test("keeps the field, playback and inspection usable", async ({
      page,
    }, info) => {
      await uploadReplay(
        page,
        path.resolve("tests/e2e/fixtures/replays/1/replay.yrp3d"),
      );
      await pauseReplay(page);
      const toggle = page.getByTestId("replay-toggle");
      const step = page.getByTestId("replay-advance");
      const initial = await toggle.getAttribute("data-replay-index");
      await step.click();
      await expect(toggle).not.toHaveAttribute("data-replay-index", initial!);
      await expect(page.getByTestId("duel-toolbar")).toBeInViewport({
        ratio: 1,
      });
      await expect(page.getByTestId("duel-phase-select")).toBeInViewport();
      await expect
        .poll(() => page.evaluate(() => window.innerWidth))
        .toBe(viewport.width);
      const card = page
        .locator(
          '[data-testid="duel-card"][data-card-zone="HAND"][data-card-details-visible="true"]',
        )
        .last();
      for (let i = 0; i < 12 && !(await card.count()); i++) await step.click();
      await expect(card).toBeInViewport();
      await page.screenshot({ path: info.outputPath("replay-board.png") });
      await card.click();
      await expect(page.getByTestId("duel-card-name")).toBeVisible();
      await page.screenshot({ path: info.outputPath("replay-detail.png") });
      await page.getByTestId("replay-extract-decks").click();
      const dialog = page.getByRole("dialog", { name: "提取录像卡组" });
      await expect(dialog).toBeInViewport({ ratio: 1 });
      await dialog.getByRole("button", { name: "关闭" }).click();
      await expect(dialog).toBeHidden();
      await page.getByTestId("duel-leave").click();
      await expect(page).toHaveURL(/\/match/);
    });
  });
}
