import { expect, type Page, test } from "@playwright/test";

import { mockLobbyResources } from "./helpers/lobbyResources";
import {
  buildMinimalDuelReplay,
  uploadReplay,
  writeReplayFixture,
} from "./helpers/replay";

declare global {
  interface Window {
    pendingFpsFrames: () => number;
  }
}

async function toggleSetting(page: Page, enabled: boolean) {
  await page.goto("/match");
  await page.getByRole("button", { name: "系统设置" }).click();
  await page.getByRole("tab", { name: "对战设置" }).click();
  const toggle = page.getByRole("checkbox", { name: "显示帧率" });
  await expect(toggle).toBeChecked({ checked: !enabled });
  await toggle.setChecked(enabled);
  await expect(toggle).toBeChecked({ checked: enabled });
}

test("only one visible duel samples frames, including after leaving and re-enabling", async ({
  page,
}, info) => {
  await mockLobbyResources(page);
  await page.addInitScript(() => {
    localStorage.setItem("language", "cn");
    if (!localStorage.getItem("__neo_setting_config__")) {
      localStorage.setItem(
        "__neo_setting_config__",
        JSON.stringify({ duel: { fieldArtwork: false } }),
      );
    }

    // Only count requests from the counter. Board animation has its own loop.
    const pending = new Set<number>();
    const request = window.requestAnimationFrame.bind(window);
    const cancel = window.cancelAnimationFrame.bind(window);
    window.requestAnimationFrame = (callback) => {
      if (!new Error().stack?.includes("/FpsCounter.tsx"))
        return request(callback);
      const id = request((timestamp) => {
        pending.delete(id);
        callback(timestamp);
      });
      pending.add(id);
      return id;
    };
    window.cancelAnimationFrame = (id) => {
      pending.delete(id);
      cancel(id);
    };
    window.pendingFpsFrames = () => pending.size;
  });
  const pending = () => page.evaluate(() => window.pendingFpsFrames());
  const counter = page.getByTestId("duel-fps");
  const file = await writeReplayFixture(
    info,
    "fps.yrp3d",
    buildMinimalDuelReplay(),
  );
  const enter = async (enabled: boolean) => {
    await toggleSetting(page, enabled);
    await uploadReplay(page, file);
    await page.getByRole("button", { name: "继续查看" }).click();
    await expect(counter).toHaveCount(enabled ? 1 : 0);
    if (enabled) {
      await expect(counter).toHaveText(/^\d+ FPS$/);
      await expect(counter).toBeInViewport({ ratio: 1 });
      await expect(counter).toHaveCSS("pointer-events", "none");
    }
    await expect.poll(pending).toBe(enabled ? 1 : 0);
  };

  await enter(true);
  for (const hidden of [true, false]) {
    await page.evaluate((hidden) => {
      Object.defineProperty(document, "hidden", {
        configurable: true,
        value: hidden,
      });
      document.dispatchEvent(new Event("visibilitychange"));
    }, hidden);
    await expect.poll(pending).toBe(hidden ? 0 : 1);
    await expect(counter).toHaveText(hidden ? "– FPS" : /^\d+ FPS$/);
  }
  await page.getByTestId("duel-leave").click();
  await expect(page).toHaveURL(/\/match/);
  await expect(counter).toHaveCount(0);
  await expect.poll(pending).toBe(0);
  await enter(false);
  await enter(true);
});
