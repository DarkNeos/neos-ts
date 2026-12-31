import { expect, type Page, test } from "@playwright/test";

import { mockLobbyResources } from "./helpers/lobbyResources";

const launcher = (page: Page) => page.getByRole("button", { name: "大厅引导" });
const title = (page: Page) => page.locator("#tour-title");
const next = (page: Page) => page.getByRole("button", { name: "下一步" });
const close = (page: Page) => page.getByRole("button", { name: "关闭引导" });
const seen = (page: Page) =>
  page.evaluate(() => localStorage.getItem("neos.matchTour.seen"));

async function quietLobby(page: Page) {
  await expect(page.getByTestId("match-mode-competitive")).toBeEnabled();
  await expect(page.getByTestId("site-entrance")).toBeHidden();
  await expect(page.getByTestId("route-veil")).toBeHidden();
  await expect(launcher(page)).toHaveAttribute("aria-expanded", "false");
  await expect(title(page)).toHaveCount(0);
}

test.beforeEach(async ({ page }) => {
  await mockLobbyResources(page);
});

test("waits for the entrance before displaying and remembering the first step", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  const now = Date.now();
  await page.clock.install({ time: now });
  await page.clock.pauseAt(now + 1000);
  await page.goto("/match", { waitUntil: "domcontentloaded" });
  await expect(title(page)).toBeAttached();
  await page.clock.runFor(100);
  await expect(page.getByTestId("site-entrance")).toBeVisible();
  await expect(title(page)).toBeHidden();
  expect(await seen(page)).toBeNull();
  const lobby = page.locator("[data-tour-viewport]");
  await lobby.evaluate((element) => {
    element.inert = true;
  });
  await page.clock.resume();
  await expect(page.getByTestId("site-entrance")).toBeHidden();
  await expect(title(page)).toBeHidden();
  expect(await seen(page)).toBeNull();
  await lobby.evaluate((element) => {
    const unrelated = document.createElement("main");
    unrelated.inert = true;
    document.body.append(unrelated);
    element.inert = false;
  });
  await expect(next(page)).toBeFocused();
  await expect(page.getByTestId("site-entrance")).toBeHidden();
  expect(await seen(page)).toBe("1");
  await page.reload({ waitUntil: "domcontentloaded" });
  await quietLobby(page);
});

async function delayDatabase(page: Page) {
  const database = Promise.withResolvers<void>();
  await page.route(/\.cdb(?:\?.*)?$/, async (route) => {
    await database.promise;
    await route.fallback();
  });
  return database.resolve;
}

test("Escape reveals the launcher even when it already has focus", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 640 });
  const resume = await delayDatabase(page);
  try {
    await page.goto("/match", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("site-entrance")).toBeHidden();
    await launcher(page).focus();
  } finally {
    resume();
  }
  await expect(title(page)).toBeVisible();
  await page.getByTestId("match-mode-appearance").scrollIntoViewIfNeeded();
  await expect(launcher(page)).not.toBeInViewport();
  await expect(launcher(page)).toBeFocused();
  await page.keyboard.press("Escape");
  await quietLobby(page);
  await expect(launcher(page)).toBeFocused();
  await expect(launcher(page)).toBeInViewport({ ratio: 0.99 });
});

test("Enter cannot activate a mode scrolled away by the first hint", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 640 });
  const resume = await delayDatabase(page);
  const appearance = page.getByTestId("match-mode-appearance");
  try {
    await page.goto("/match", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("site-entrance")).toBeHidden();
    await appearance.focus();
    await expect(appearance).toBeInViewport();
  } finally {
    resume();
  }
  await expect(title(page)).toBeVisible();
  await expect(appearance).not.toBeInViewport();
  await expect(next(page)).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(title(page)).toHaveText("单人模式");
  await expect(page.getByRole("dialog")).toHaveCount(1);
});

for (const scenario of [
  "once",
  "behind a dialog",
  "back to its original size",
]) {
  test(`resizing the lobby ${scenario} cannot leave focus on a mode scrolled out of sight`, async ({
    page,
  }) => {
    const dialog = scenario === "behind a dialog";
    await page.setViewportSize({ width: 390, height: 640 });
    await page.goto("/match", { waitUntil: "domcontentloaded" });
    await expect(next(page)).toBeFocused();
    const appearance = page.getByTestId("match-mode-appearance");
    await appearance.focus();
    await expect(appearance).toBeInViewport();
    if (dialog) {
      await page.keyboard.press("Enter");
      await expect(title(page)).toBeHidden();
      await expect(page.locator(".neos-modal :focus")).toHaveCount(1);
    }
    if (scenario === "back to its original size") {
      // Browsers can coalesce a rapid sequence into a single resize event.
      await page.evaluate(() => window.dispatchEvent(new Event("resize")));
    } else {
      await page.setViewportSize({ width: 390, height: 634 });
    }
    if (dialog) {
      await page.keyboard.press("Escape");
      await expect(title(page)).toBeVisible();
    }
    await expect(page.getByTestId("deck-edit")).toBeInViewport();
    await expect(appearance).not.toBeInViewport();
    await expect(next(page)).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(title(page)).toHaveText("单人模式");
  });
}

test("focus follows the final hint size when leaving compact layout", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 449 });
  await page.goto("/match", { waitUntil: "domcontentloaded" });
  await next(page).click();
  const mode = page.getByTestId("match-mode-mc-custom-room");
  await mode.focus();
  await expect(mode).toBeFocused();
  await page.setViewportSize({ width: 390, height: 452 });
  await expect(next(page)).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(title(page)).toHaveText("双人组队（2v2）");
});

test("the first hint preserves focus on a partly visible mode", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 620 });
  const resume = await delayDatabase(page);
  const classic = page.getByTestId("match-mode-classic");
  try {
    await page.goto("/match", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("site-entrance")).toBeHidden();
    await classic.focus();
    await expect(classic).toBeFocused();
  } finally {
    resume();
  }
  await expect(title(page)).toBeVisible();
  await expect(classic).toBeInViewport();
  await expect(classic).toBeFocused();
});

test("Escape when a room dialog mounts cannot dismiss the guide underneath", async ({
  page,
}) => {
  await page.goto("/match", { waitUntil: "domcontentloaded" });
  await expect(next(page)).toBeFocused();
  for (let i = 0; i < 3; i++) await next(page).click();
  await expect(title(page)).toHaveText("怀旧服");
  // Deliver Escape before the scheduled tour layout has observed the dialog.
  await page.getByTestId("match-mode-classic").evaluate(
    (button) =>
      new Promise<void>((resolve) => {
        const observer = new MutationObserver(() => {
          if (!document.querySelector('[data-testid="classic-408"]')) return;
          observer.disconnect();
          document.dispatchEvent(
            new KeyboardEvent("keydown", { key: "Escape" }),
          );
          resolve();
        });
        observer.observe(document.body, { childList: true, subtree: true });
        button.click();
      }),
  );
  await expect(title(page)).toBeHidden();
  await expect(launcher(page)).toHaveAttribute("data-tour-step", "Classic");
  await expect(
    page.locator('.neos-modal [data-testid="classic-408"]'),
  ).toBeVisible();
  await expect(page.locator(".neos-modal :focus")).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(title(page)).toBeVisible();
  await expect(title(page)).toHaveText("怀旧服");
});

test("a pending start rechecks the browser preference after a blocking dialog", async ({
  page,
}) => {
  const resume = await delayDatabase(page);
  await page.goto("/match", { waitUntil: "domcontentloaded" });
  try {
    await expect(page.getByTestId("match-mode-competitive")).toBeDisabled();
    await expect(title(page)).toHaveCount(0);
    await page.getByTestId("match-mode-replay").click();
    await expect(page.getByRole("dialog", { name: "选择回放" })).toBeVisible();
  } finally {
    resume();
  }
  await expect(title(page)).toBeAttached();
  await expect(title(page)).toBeHidden();
  expect(await seen(page)).toBeNull();
  await page.evaluate(() => localStorage.setItem("neos.matchTour.seen", "1"));
  await page.keyboard.press("Escape");
  await quietLobby(page);
  await expect(page.getByTestId("match-mode-replay")).toBeFocused();
});

test("closing early preserves independent first visits when starting in the editor", async ({
  page,
}) => {
  await page.goto("/build", { waitUntil: "domcontentloaded" });
  await expect(title(page)).toHaveText("搜卡");
  await close(page).click();
  expect(await seen(page)).toBeNull();
  await page.getByRole("link", { name: "匹配", exact: true }).click();
  await expect(title(page)).toHaveText("组建卡组");
  await next(page).click();
  await expect(title(page)).toHaveText("单人模式");
  await close(page).click();
  await expect(launcher(page)).toBeFocused();
  await page.reload({ waitUntil: "domcontentloaded" });
  await quietLobby(page);
  await page.getByTestId("deck-edit").click();
  await expect(page.getByRole("button", { name: "组卡引导" })).toBeEnabled();
  await expect(title(page)).toHaveCount(0);
  await page.goBack({ waitUntil: "domcontentloaded" });
  await quietLobby(page);
  for (let run = 0; run < 2; run++) {
    await launcher(page).click();
    await expect(title(page)).toHaveText("组建卡组");
    await expect(page.getByText("第 1 步，共 11 步")).toBeVisible();
    await next(page).click();
    await page.keyboard.press("Escape");
    await expect(launcher(page)).toBeFocused();
  }
});

const settingsHint =
  "在「语言」里切换界面语言，在「音频设置」里开启音乐和音效。";
const avatarHint = "点击头像，从菜单中打开「系统设置」。 " + settingsHint;
const steps = [
  ["卡组编辑", "点击「卡组编辑」进入组卡页。"],
  ["单人模式", "和人机进行 1v1 对战。"],
  [
    "自定义房间",
    "通过「高级选项 → 决斗模式 → 双人组队（2v2）」创建双人对战房间。",
  ],
  ["怀旧服", "游玩怀旧服，体验复古游戏王的乐趣。"],
  ["自定义房间", "展开「高级选项」，可以设置自定义对局。"],
  ["MC竞技匹配", "想和高手过招？来试试 MC 竞技匹配，冲击天梯排名。"],
  [
    "MC娱乐匹配",
    "不想被主流卡组恶心？来试试娱乐向的环境，这里可以尽情享受游戏王的乐趣。",
  ],
  ["录像回放", /本地录像.*开始回放/],
  ["MC观战列表", /登录萌卡.*房间.*进入观战/],
  ["系统设置", settingsHint],
  ["外观", "这里可以更换卡套等外观。"],
] as const;

async function checkPosition(page: Page, name: string) {
  const target = page.getByRole("button", { name, exact: true });
  const ring = page.getByTestId("tour-highlight");
  const panel = page.locator('[aria-labelledby="tour-title"]');
  await expect(target).toBeInViewport({ ratio: 0.99 });
  await expect(ring).toBeVisible();
  await expect(panel).toBeInViewport({ ratio: 0.99 });
  await expect
    .poll(async () => {
      const a = (await target.boundingBox())!;
      const h = (await ring.boundingBox())!;
      const b = (await panel.boundingBox())!;
      return (
        Math.abs(h.x + 3 - a.x) < 1 &&
        Math.abs(h.y + 3 - a.y) < 1 &&
        Math.abs(h.width - 6 - a.width) < 1 &&
        Math.abs(h.height - 6 - a.height) < 1 &&
        (b.x + b.width <= a.x ||
          b.y + b.height <= a.y ||
          b.x >= a.x + a.width ||
          b.y >= a.y + a.height)
      );
    })
    .toBe(true);
}

for (const phone of [false, true]) {
  test.describe(phone ? "phone" : "desktop", () => {
    test.use(
      phone
        ? {
            viewport: { width: 390, height: 844 },
            isMobile: true,
            hasTouch: true,
          }
        : {},
    );
    test("each step points at its real button without triggering it, then the editor still gets a tour", async ({
      page,
    }, info) => {
      const actions: string[] = [];
      await page.route(/\/accounts\/authUser|\/ygopro\/match/, (route) => {
        actions.push("matchmaking");
        return route.abort();
      });
      await page.routeWebSocket(/^wss:/, (socket) => {
        actions.push(socket.url());
      });
      // Exercise both guest and signed-in queue buttons without a live account.
      const login = Buffer.from(
        "id=12345&external_id=12345&username=observer&token=test",
      ).toString("base64");
      await page.goto(
        phone ? "/match" : "/match/?sso=" + encodeURIComponent(login),
        { waitUntil: "domcontentloaded" },
      );
      await expect(next(page)).toBeFocused();
      const preferences = () => page.evaluate(() => ({ ...localStorage }));
      const before = await preferences();
      const deck = page.getByTestId("match-deck-select");
      const selected = await deck.textContent();
      for (const [index, [name, hint]] of steps.entries()) {
        const viaAvatar = phone && name === "系统设置";
        await expect(page.locator("#tour-body")).toHaveText(
          viaAvatar ? avatarHint : hint,
        );
        await expect(
          page.getByText(`第 ${index + 1} 步，共 ${steps.length} 步`),
        ).toBeVisible();
        await checkPosition(page, viaAvatar ? "账号菜单" : name);
        await close(page).click({ trial: true });
        if ([0, 2, 6, 9, 10].includes(index))
          await page.screenshot({
            path: info.outputPath(`step-${index + 1}.png`),
            animations: "disabled",
          });
        const advance =
          index < steps.length - 1
            ? next(page)
            : page.getByRole("button", { name: "完成", exact: true });
        if (phone) await advance.tap();
        else await advance.click();
      }
      await quietLobby(page);
      await expect(launcher(page)).toBeFocused();
      await expect(launcher(page)).toBeInViewport();
      expect(actions).toEqual([]);
      expect(await preferences()).toEqual(before);
      expect(await deck.textContent()).toEqual(selected);
      await expect(page.getByRole("dialog")).toHaveCount(0);
      await page.reload({ waitUntil: "domcontentloaded" });
      await quietLobby(page);
      if (phone) {
        await launcher(page).tap();
        for (let step = 1; step < 8; step++) await next(page).tap();
        await expect(title(page)).toHaveText("录像回放");
        await close(page).tap();
        await expect(launcher(page)).toBeFocused();
        await expect(launcher(page)).toBeInViewport();
      }
      await page.getByTestId("deck-edit").click();
      await expect(title(page)).toHaveText("搜卡");
      await expect(next(page)).toBeFocused();
      await close(page).click();
      await page.goBack({ waitUntil: "domcontentloaded" });
      await quietLobby(page);
    });
  });
}

test("a manual tour follows the visible settings entry across a resize", async ({
  page,
}) => {
  await page.goto("/match", { waitUntil: "domcontentloaded" });
  await close(page).click();
  await launcher(page).click();
  for (let i = 0; i < 9; i++) await next(page).click();
  await expect(title(page)).toHaveText("系统设置");
  await checkPosition(page, "系统设置");
  await page.getByRole("button", { name: "系统设置" }).click();
  const dialog = page.getByRole("dialog", { name: "系统设置" });
  await expect(title(page)).toBeHidden();
  await dialog.getByRole("tab", { name: "音频设置" }).click();
  const music = dialog.getByRole("checkbox", { name: "开启音乐" });
  const effects = dialog.getByRole("checkbox", { name: "开启音效" });
  await music.check();
  await expect(effects).not.toBeChecked();
  await effects.check();
  await expect(music).toBeChecked();
  await page.keyboard.press("Escape");
  await expect(title(page)).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator("#tour-body")).toHaveText(avatarHint);
  await checkPosition(page, "账号菜单");
  await page.getByRole("button", { name: "账号菜单" }).click();
  await expect(title(page)).toBeHidden();
  await page.getByRole("menuitem", { name: "系统设置" }).click();
  await expect(music).toBeChecked();
  await expect(effects).toBeChecked();
  await dialog.getByRole("tab", { name: "语言" }).click();
  await dialog.getByText("English").click();
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  const start = page.getByRole("button", { name: "Lobby tour" });
  await start.click();
  for (let i = 0; i < 9; i++)
    await page.getByRole("button", { name: "Next", exact: true }).click();
  await expect(page.locator("#tour-body")).toContainText("avatar");
  await page.setViewportSize({ width: 1280, height: 720 });
  await checkPosition(page, "System Settings");
  await expect(page.locator("#tour-body")).not.toContainText("avatar");
  await page.getByRole("button", { name: "Close tour" }).click();
  await expect(start).toBeFocused();
  await page.getByRole("button", { name: "System Settings" }).click();
  await expect(
    page.getByRole("checkbox", { name: "Music", exact: true }),
  ).toBeChecked();
  await expect(
    page.getByRole("checkbox", { name: "Sound effects" }),
  ).toBeChecked();
});

test("the highlighted room dialogs own Escape and expose the advertised options", async ({
  page,
}) => {
  await page.goto("/match", { waitUntil: "domcontentloaded" });
  await next(page).click();
  await page.getByTestId("match-mode-single-player").click();
  await expect(page.getByTestId("single-player-ai-select")).toBeVisible();
  await expect(page.getByTestId("single-player-server")).toHaveCount(2);
  await expect(title(page)).toBeHidden();
  await expect(
    page.getByRole("dialog", { name: "单人模式" }).locator(":focus"),
  ).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(title(page)).toBeVisible();
  await next(page).click();
  await page.getByTestId("match-mode-custom-room").click();
  await expect(page.getByTestId("match-modal-server")).toContainText("Koishi");
  await page.getByTestId("match-advanced-toggle").click();
  await page.getByTestId("match-advanced-mode").click();
  await page.getByRole("option", { name: "双人组队（2v2）" }).click();
  await page.getByTestId("match-advanced-room-name").fill("demo");
  await page.getByTestId("match-advanced-start-lp").fill("6000");
  await expect(page.getByTestId("match-advanced-preview")).toHaveText(
    "T,LP6000#demo",
  );
  await page.keyboard.press("Escape");
  await next(page).click();
  await page.getByTestId("match-mode-classic").click();
  await expect(page.getByTestId("classic-408")).toBeEnabled();
  await page.getByTestId("classic-1103").click();
  await expect(page.getByTestId("match-modal-server")).toContainText("1103");
  await expect(page.getByTestId("match-modal-join")).toBeEnabled();
  const room = page.getByRole("dialog", { name: /1103/ });
  await expect(room.locator(":focus")).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(room).toBeHidden();
  await expect(title(page)).toBeVisible();
  await close(page).click();
  await page.getByTestId("match-mode-custom-room").click();
  await expect(page.getByTestId("match-modal-password")).toHaveValue(
    "T,LP6000#demo",
  );
});

test("the first step leaves the deck picker and its options usable", async ({
  page,
}) => {
  await page.goto("/match", { waitUntil: "domcontentloaded" });
  await expect(next(page)).toBeFocused();
  const picker = page.getByTestId("match-deck-select");
  await picker.click();
  await expect(title(page)).toBeHidden();
  await page.getByRole("option", { name: "Hero", exact: true }).click();
  await expect(picker).toContainText("Hero");
  await expect(title(page)).toBeVisible();
  await close(page).click();
  await expect(picker).toContainText("Hero");
});
