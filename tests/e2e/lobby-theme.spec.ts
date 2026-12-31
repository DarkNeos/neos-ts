import { expect, type Page, test } from "@playwright/test";

import { returningDeckEditor } from "./helpers/deckTour";
import { mockLobbyResources, returningLobby } from "./helpers/lobbyResources";

test.beforeEach(returningLobby);
test.beforeEach(returningDeckEditor);
test.beforeEach(async ({ page }) => mockLobbyResources(page));

async function checkSlots(page: Page, name: string) {
  await expect(page.getByTestId("route-veil")).toHaveCount(0);
  const enabled = await page.evaluate(async () => {
    const { activeTheme } = await import("/src/themes/active.ts");
    return Object.keys(activeTheme);
  });
  const slots = page.locator("[data-theme-slot]");
  const expected = ["backdrop", name].filter((slot) => enabled.includes(slot));
  await expect(slots).toHaveCount(expected.length);
  for (const slot of expected) {
    const host = page.locator(`[data-theme-slot="${slot}"]`);
    await expect(host).toHaveCount(1);
    await expect(host).toHaveAttribute("aria-hidden", "true");
    await expect(host).toHaveAttribute("inert", "");
    await expect(host).toHaveCSS("pointer-events", "none");
    await expect(host.locator(":scope > *").first()).toBeVisible();
  }
}

test("direct entries mount the selected decorations on desktop and phone", async ({
  page,
}) => {
  for (const [path, name] of [
    ["/", "home"],
    ["/match/", "match"],
    ["/build", "build"],
  ]) {
    await page.goto(path, { waitUntil: "domcontentloaded" });
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await checkSlots(page, name);
    await page.setViewportSize({ width: 390, height: 844 });
    await checkSlots(page, name);
    await page.setViewportSize({ width: 1280, height: 720 });
  }
});

test("lobby art follows the outlet, leaving deck controls and replay usable", async ({
  page,
}) => {
  await page.goto("/replay", { waitUntil: "domcontentloaded" });
  await expect(page.getByRole("alert")).toBeVisible();
  const home = page.getByRole("link", { name: "主页" });
  const picker = page.getByTestId("match-deck-select");
  await home.click();
  await page.getByRole("button", { name: "开始游戏" }).waitFor();
  await checkSlots(page, "home");
  await page.goBack();
  await expect(page.getByRole("alert")).toBeVisible();
  await expect(page.locator("[data-theme-slot]")).toHaveCount(0);

  for (let visit = 0; visit < 2; visit++) {
    await home.click();
    await page.getByRole("button", { name: "开始游戏" }).click();
    await expect(picker).toBeVisible();
    await checkSlots(page, "match");
    await page.getByRole("link", { name: "组卡" }).click();
    await expect(page.getByTestId("deck-search-input")).toBeVisible();
    await checkSlots(page, "build");
  }
  await page.goBack();
  await picker.click();
  await page.getByRole("option", { name: "Hero", exact: true }).click();
  await expect(picker).toContainText("Hero");
  await page.getByRole("button", { name: "卡组编辑" }).click();
  const search = page.getByTestId("deck-search-input");
  await search.fill("青眼白龙");
  await search.press("Enter");
  await page
    .locator('[data-card-source="search"][data-card-code="89631139"]')
    .click({ button: "right" });
  await expect(
    page.locator('[data-card-source="main"][data-card-code="89631139"]'),
  ).toHaveCount(1);
  await page.goBack();
  await expect(picker).toBeVisible();
});
