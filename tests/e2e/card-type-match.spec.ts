import { readFile } from "node:fs/promises";

import { expect, type Locator, type Page, test } from "@playwright/test";
import initSqlJs from "sql.js";

import { returningDeckEditor } from "./helpers/deckTour";
import { mockLobbyResources } from "./helpers/lobbyResources";

test.beforeEach(returningDeckEditor);
test.beforeEach(async ({ page }) => {
  await mockLobbyResources(page);
  // Use real card rows in a small OCG result set so every match fits on one page.
  const SQL = await initSqlJs();
  const db = new SQL.Database(await readFile("src/assets/1103/zh-CN.cdb"));
  db.run(`DELETE FROM datas WHERE id NOT IN
    (50091196, 63977008, 44508094, 89631139, 23995346, 24094653, 44095762)`);
  const release = Buffer.from(db.export());
  db.close();
  await page.route("**/cards.cdb*", (route) =>
    route.fulfill({ body: release }),
  );
  await page.route("**/1103/zh-CN.cdb", (route) => route.continue());
  await page.route("**/strings.conf", (route) =>
    route.fulfill({
      body: `!system 1050 怪兽
!system 1051 魔法
!system 1052 陷阱
!system 1056 融合
!system 1062 调整
!system 1063 同调`,
    }),
  );
  await page.route("**/ygopro-images-*/**", (route) => route.abort());
  await page.goto("/build");
  await expect(page.getByTestId("deck-environment-select")).toHaveText("OCG");
});

function filterControls(page: Page, mobile: boolean) {
  const press = (target: Locator) => (mobile ? target.tap() : target.click());
  const dialog = page.getByRole("dialog", { name: "卡片筛选" });
  const button = (name: string) =>
    dialog.getByRole("button", { name, exact: true });
  const open = () =>
    press(page.getByRole("button", { name: "筛选", exact: true }));
  const confirm = () => press(button("确定"));
  const any = button("满足任一");
  const all = button("满足全部");
  const select = async (field: string, ...labels: string[]) => {
    const box = dialog.getByRole("combobox", { name: field });
    await press(box);
    for (const name of labels)
      await press(page.getByRole("option", { name, exact: true }));
    await box.press("Escape");
  };
  const results = page.locator('[data-card-source="search"]');
  const expectCodes = (...ids: number[]) =>
    expect
      .poll(() =>
        results.evaluateAll((cards) =>
          cards.map((c) => Number(c.getAttribute("data-card-code"))),
        ),
      )
      .toEqual(ids);
  return {
    press,
    dialog,
    button,
    open,
    confirm,
    any,
    all,
    select,
    results,
    expectCodes,
  };
}

for (const mobile of [false, true]) {
  test.describe(mobile ? "phone" : "desktop", () => {
    if (mobile)
      test.use({
        isMobile: true,
        hasTouch: true,
        viewport: { width: 375, height: 812 },
      });

    test("applies the type mode with its tags and restores defaults on clear or reset", async ({
      page,
    }) => {
      const {
        press,
        dialog,
        button,
        open,
        confirm,
        any,
        all,
        select,
        results,
        expectCodes,
      } = filterControls(page, mobile);
      const either = [44508094, 50091196, 63977008];
      await open();
      await expect(any).toHaveAttribute("aria-pressed", "true");
      await expect(all).toBeDisabled();
      await select("类型", "调整", "同调");
      await confirm();
      await expectCodes(...either);
      await open();
      await press(all);
      await confirm();
      await expectCodes(50091196);
      await open();
      await expect(all).toHaveAttribute("aria-pressed", "true");
      await press(any);
      await press(button("取消"));
      await expectCodes(50091196);
      await open();
      await expect(all).toHaveAttribute("aria-pressed", "true");
      await press(any);
      await confirm();
      await expectCodes(...either);

      await open();
      await press(button("清空"));
      await select("类型", "怪兽", "融合");
      await confirm();
      await expectCodes(23995346, ...either, 89631139);
      await open();
      await press(all);
      await confirm();
      await expectCodes(23995346);
      await open();
      const removeTag = dialog.locator(".neos-select-selection-item-remove");
      await press(removeTag.first());
      await expect(all).toBeDisabled();
      await expect(all).toHaveAttribute("aria-pressed", "true");
      await press(removeTag);
      await expect(any).toHaveAttribute("aria-pressed", "true");
      await press(button("取消"));
      await open();
      await expect(all).toHaveAttribute("aria-pressed", "true");
      await expect(removeTag).toHaveCount(2);
      await press(dialog.locator(".neos-select-clear"));
      await expect(any).toHaveAttribute("aria-pressed", "true");
      await select("类型", "魔法");
      await expect(all).toBeDisabled();
      await confirm();
      await expectCodes(24094653);
      await open();
      await select("类型", "陷阱");
      await press(all);
      await confirm();
      await expect(page.getByText("找不到相应卡片")).toBeVisible();
      await open();
      await press(any);
      await confirm();
      await expectCodes(24094653, 44095762);

      await open();
      await press(all);
      await press(button("清空"));
      await expect(any).toHaveAttribute("aria-pressed", "true");
      await select("类型", "调整", "同调");
      await press(all);
      await confirm();
      await press(
        page
          .locator("div:has(> [data-tour=filter])")
          .getByRole("button", { name: "重置" }),
      );
      await expect(results).toHaveCount(7);
      await open();
      await expect(any).toHaveAttribute("aria-pressed", "true");
      await expect(all).toBeDisabled();
      await expect(dialog.locator(".neos-select-selection-item")).toHaveCount(
        0,
      );
    });

    test("combines types with levels and keywords and keeps Deck Plaza separate", async ({
      page,
    }) => {
      const { press, open, confirm, all, select, expectCodes } = filterControls(
        page,
        mobile,
      );
      const query = page.getByTestId("deck-search-input");
      await press(page.getByTestId("deck-search-name-only"));
      await query.fill("同调士");
      await open();
      await select("类型", "调整", "同调");
      await select("星级", "2", "8");
      await confirm();
      await expectCodes(50091196);
      await open();
      await select("星级", "3");
      await confirm();
      await expectCodes(50091196, 63977008);
      await open();
      await press(all);
      await confirm();
      await expectCodes(50091196);

      await page.route("**/api/mdpro3/deck/list?*", (route) => {
        const keyword = new URL(route.request().url()).searchParams.get(
          "keyWord",
        );
        return route.fulfill({
          json: {
            code: 0,
            data: {
              total: 1,
              records: [
                {
                  deckId: "public",
                  deckName: keyword + "卡组",
                  deckContributor: "player",
                  userId: 12345,
                  deckCase: 1082012,
                  isDelete: false,
                },
              ],
            },
          },
        });
      });
      await press(page.getByRole("button", { name: "卡组广场", exact: true }));
      await expect(query).toHaveValue("");
      await query.fill("青眼");
      await press(page.getByTestId("deck-search-submit"));
      await expect(page.getByTestId("mdpro-online-deck")).toContainText(
        "青眼卡组",
      );
      await press(
        page.getByRole("button", { name: "卡片数据库", exact: true }),
      );
      await expect(query).toHaveValue("同调士");
      await expectCodes(50091196);
      await query.fill("");
      await query.press("Enter");
      await press(page.getByTestId("deck-environment-select"));
      await press(page.getByRole("option", { name: "1103", exact: true }));
      await expectCodes(25165047, 50091196);
    });
  });
}
