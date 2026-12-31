import { expect, type Page, test } from "@playwright/test";

import { mockLobbyResources } from "./helpers/lobbyResources";

for (const [locale, html, start, settings, tab, name] of [
  ["zh-CN", "zh-CN", "开始游戏", "系统设置", "语言", "简体中文"],
  ["zh-TW", "zh-TW", "開始遊戲", "系統設定", "語言", "繁體中文（台灣）"],
  ["en-GB", "en", "Start game", "System Settings", "Language", "English"],
  ["ja-JP", "ja", "ゲーム開始", "システム設定", "言語", "日本語"],
  [
    "pt-BR",
    "pt-BR",
    "Iniciar jogo",
    "Configurações do sistema",
    "Idioma",
    "Português do Brasil",
  ],
]) {
  test.describe(locale, () => {
    test.use({ locale });

    test("a fresh profile uses the browser language without saving it", async ({
      page,
    }) => {
      await mockLobbyResources(page);
      await page.goto("/", { waitUntil: "domcontentloaded" });
      await expect(
        page.getByRole("button", { name: start, exact: true }),
      ).toBeVisible();
      await expect(page.locator("html")).toHaveAttribute("lang", html);
      await page.getByRole("button", { name: settings }).click();
      await page.getByRole("tab", { name: tab }).click();
      await expect(page.getByRole("radio", { name })).toBeChecked();
      expect(
        await page.evaluate(() => localStorage.getItem("language")),
      ).toBeNull();
    });
  });
}

async function openHome(page: Page, languages: readonly string[]) {
  await page.addInitScript((languages) => {
    Object.defineProperties(navigator, {
      languages: { value: languages },
      language: { value: languages[0] },
    });
  }, languages);
  await mockLobbyResources(page);
  await page.goto("/", { waitUntil: "domcontentloaded" });
}

test("reopening with the same storage follows new preferences after a match or fallback", async ({
  context,
}) => {
  for (const [preferences, start] of [
    [["fr", "ja"], "ゲーム開始"],
    [["fr"], "开始游戏"],
    [["en"], "Start game"],
  ] as const) {
    const page = await context.newPage();
    await openHome(page, preferences);
    await expect(
      page.getByRole("button", { name: start, exact: true }),
    ).toBeVisible();
    expect(
      await page.evaluate(() => localStorage.getItem("language")),
    ).toBeNull();
    await page.close();
  }
});

test("the latest manual choice survives reload and a new browser language", async ({
  page,
  context,
}) => {
  await openHome(page, ["en-GB"]);
  await page.getByRole("button", { name: "System Settings" }).click();
  await page.getByRole("tab", { name: "Language" }).click();
  await page.getByText("繁體中文（台灣）", { exact: true }).click();
  await expect(page.getByRole("button", { name: "開始遊戲" })).toBeVisible();
  await page.reload({ waitUntil: "domcontentloaded" });
  await expect(page.locator("html")).toHaveAttribute("lang", "zh-TW");
  await page.close();

  const reopened = await context.newPage();
  await openHome(reopened, ["ja-JP"]);
  await expect(
    reopened.getByRole("button", { name: "開始遊戲" }),
  ).toBeVisible();
  await reopened.getByRole("button", { name: "系統設定" }).click();
  await reopened.getByRole("tab", { name: "語言" }).click();
  await expect(
    reopened.getByRole("radio", { name: "繁體中文（台灣）" }),
  ).toBeChecked();
  await reopened.getByText("简体中文", { exact: true }).click();
  await expect(
    reopened.getByRole("button", { name: "开始游戏" }),
  ).toBeVisible();
  await reopened.reload({ waitUntil: "domcontentloaded" });
  await expect(reopened.locator("html")).toHaveAttribute("lang", "zh-CN");
  expect(await reopened.evaluate(() => localStorage.getItem("language"))).toBe(
    "cn",
  );
});

test("a saved Simplified Chinese choice from an older profile takes precedence", async ({
  page,
}) => {
  await page.addInitScript(() => localStorage.setItem("language", "cn"));
  await openHome(page, ["ja-JP"]);
  await expect(page.getByRole("button", { name: "开始游戏" })).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("lang", "zh-CN");
});
