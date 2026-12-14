import { expect, test } from "@playwright/test";

test("animation checkbox defaults on for old settings, ignores system motion and persists", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.addInitScript(() => {
    localStorage.setItem("language", "cn");
    if (!localStorage.getItem("__neo_setting_config__")) {
      localStorage.setItem(
        "__neo_setting_config__",
        JSON.stringify({ animation: { speed: 0.42 } }),
      );
    }
  });

  const openAnimations = async () => {
    await page.goto("/");
    await page.getByRole("button", { name: "账号菜单" }).hover();
    await page.getByRole("menuitem", { name: /系统设置/ }).click();
    await page.getByRole("tab", { name: /^动画/ }).click();
  };
  const closeSettings = async () => {
    await page.locator(".neos-modal-wrap").click({ position: { x: 5, y: 5 } });
    await expect(page.getByRole("dialog")).toHaveCount(0);
  };
  await openAnimations();
  const checkbox = page.getByRole("checkbox", { name: "启用动画" });
  await expect(checkbox).toBeChecked();
  await expect(page.getByRole("slider")).toHaveAttribute(
    "aria-valuenow",
    "0.42",
  );
  await expect(page.locator("html")).toHaveAttribute(
    "data-neos-animation",
    "enabled",
  );
  await page.evaluate(() => {
    const indicator = document.createElement("span");
    indicator.className = "anticon-spin";
    indicator.id = "animation-test-indicator";
    document.body.append(indicator);
  });
  expect(
    await page
      .locator("#animation-test-indicator")
      .evaluate((el) => getComputedStyle(el).animationName),
  ).not.toBe("none");

  await checkbox.uncheck();
  await expect(page.locator("html")).toHaveAttribute(
    "data-neos-animation",
    "disabled",
  );
  await expect(page.locator("#animation-test-indicator")).toHaveCSS(
    "animation-name",
    "none",
  );
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          JSON.parse(localStorage.getItem("__neo_setting_config__")!).animation
            .enabled,
      ),
    )
    .toBe(false);
  await closeSettings();

  await openAnimations();
  await expect(checkbox).not.toBeChecked();
  await expect(page.locator("html")).toHaveAttribute(
    "data-neos-animation",
    "disabled",
  );
  await checkbox.check();
  await expect(page.locator("html")).toHaveAttribute(
    "data-neos-animation",
    "enabled",
  );
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          JSON.parse(localStorage.getItem("__neo_setting_config__")!).animation
            .enabled,
      ),
    )
    .toBe(true);
  await closeSettings();
});

test.describe("touch settings", () => {
  test.use({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  test("account actions stay behind the settings opened from the menu", async ({
    page,
  }) => {
    await page.goto("/", { waitUntil: "domcontentloaded" });
    await page.getByRole("button", { name: "账号菜单" }).tap();
    await page.getByRole("menuitem", { name: "系统设置" }).tap();
    const dialog = page.getByRole("dialog", { name: "系统设置" });
    const header = dialog.locator(".neos-modal-header");
    await header.tap({ position: { x: 200, y: 24 }, timeout: 2000 });
    await expect(page.getByRole("menu")).toBeHidden();
    await dialog.getByRole("tab", { name: "语言" }).tap();
    await expect(dialog.getByRole("radio", { name: "English" })).toBeVisible();
  });
});

for (const mode of ["normal", "reduced", "disabled"] as const) {
  test(`settings take Escape during entry with ${mode} motion`, async ({
    page,
  }) => {
    await page.emulateMedia({
      reducedMotion: mode === "reduced" ? "reduce" : "no-preference",
    });
    await page.addInitScript((mode) => {
      localStorage.setItem(
        "__neo_setting_config__",
        JSON.stringify({ animation: { enabled: mode !== "disabled" } }),
      );
    }, mode);
    await page.goto("/match", { waitUntil: "domcontentloaded" });
    const trigger = page.getByRole("button", { name: "系统设置", exact: true });
    const dialog = page.getByRole("dialog", { name: "系统设置" });
    const animations = await page.evaluateHandle(() => {
      const names: string[] = [];
      document.addEventListener(
        "animationstart",
        (e) => {
          if (
            e.target instanceof Element &&
            e.target.closest('[role="dialog"]')
          )
            names.push(e.animationName);
        },
        true,
      );
      const entered = new Promise<number>((resolve) => {
        document.addEventListener("keydown", () => resolve(performance.now()), {
          once: true,
          capture: true,
        });
      });
      return { names, entered };
    });
    await trigger.press("Enter");
    await expect(dialog).toBeVisible();
    await animations.evaluate(async ({ entered }) => {
      const start = await entered;
      await new Promise((resolve) =>
        setTimeout(resolve, Math.max(0, 400 - (performance.now() - start))),
      );
    });
    expect(
      await dialog.evaluate((el) => el.contains(document.activeElement)),
    ).toBe(true);
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(trigger).toBeFocused();
    const observed = await animations.evaluate(({ names }) => names);
    for (const name of ["dialogIn", "dialogOut", "bannerTrace", "emblemIn"]) {
      expect(observed.some((value) => value.includes(name))).toBe(
        mode === "normal",
      );
    }

    if (mode === "normal") {
      const finished = await page.evaluateHandle(() => {
        const names: string[] = [];
        document.addEventListener("animationend", (event) => {
          if (
            event.target instanceof Element &&
            event.target.closest('[role="dialog"]')
          )
            names.push(event.animationName);
        });
        return names;
      });
      await trigger.press("Enter");
      for (const part of ["dialogIn", "emblemIn", "bannerTrace"]) {
        await expect
          .poll(() =>
            finished.evaluate(
              (names, part) => names.some((name) => name.includes(part)),
              part,
            ),
          )
          .toBe(true);
      }
      await page.keyboard.press("Escape");
      await expect(trigger).toBeFocused();
    }
  });
}

test("restoring game motion keeps the open settings panel visible", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/match", { waitUntil: "domcontentloaded" });
  const trigger = page.getByRole("button", { name: "系统设置", exact: true });
  await trigger.press("Enter");
  const dialog = page.getByRole("dialog", { name: "系统设置" });
  await dialog.getByRole("tab", { name: /^动画/ }).click();
  const enabled = dialog.getByRole("checkbox", { name: "启用动画" });
  await enabled.uncheck();
  await expect(dialog).toHaveCSS("opacity", "1");
  const observed = await dialog.evaluateHandle((panel) => {
    const names: string[] = [];
    panel.addEventListener("animationstart", (event) =>
      names.push((event as AnimationEvent).animationName),
    );
    return { panel, names };
  });
  await enabled.check();
  const { opacity, names } = await observed.evaluate(
    async ({ panel, names }) => {
      const opacity = [];
      const start = performance.now();
      do {
        await new Promise((resolve) => requestAnimationFrame(resolve));
        opacity.push(Number(getComputedStyle(panel).opacity));
      } while (performance.now() - start < 350);
      return { opacity, names };
    },
  );
  expect(opacity.every((value) => value === 1)).toBe(true);
  expect(
    names.filter((name) => /dialogIn|emblemIn|bannerTrace/.test(name)),
  ).toEqual([]);
  await page.keyboard.press("Escape");
  await expect(trigger).toBeFocused();
  await trigger.press("Enter");
  await expect
    .poll(() => dialog.evaluate((el) => getComputedStyle(el).animationName))
    .toContain("dialogIn");
  await page.keyboard.press("Escape");
  await expect(trigger).toBeFocused();
});
