import { expect, test } from "@playwright/test";

import {
  expectOpeningDraws,
  observeAudio,
  openAudioSettings,
  playback,
} from "../helpers/audio";
import {
  expectMyTurn,
  installOnlyLiveDeck,
  LIVE_E2E_ENABLED,
  readYdkDeck,
  startAiDuel,
  surrenderAndClosePage,
} from "../helpers/live";

test("AI duel plays music and opening effects at independent volumes", async ({
  page,
}) => {
  test.skip(!LIVE_E2E_ENABLED, "Requires a live ygopro server");
  test.setTimeout(180000);
  await observeAudio(page);
  await installOnlyLiveDeck(
    page,
    await readYdkDeck(
      "tests/e2e/fixtures/live/decks/select-idle-cmd-basic.ydk",
      "E2E audio",
    ),
  );
  await page.goto("/match", { waitUntil: "domcontentloaded" });
  await openAudioSettings(page);
  await page.getByRole("slider", { name: "音乐音量" }).fill("0.32");
  await page.getByRole("slider", { name: "音效音量" }).fill("0.46");
  await page.getByRole("checkbox", { name: "开启音乐" }).check();
  await page.getByRole("checkbox", { name: "开启音效" }).check();
  await startAiDuel(page);
  try {
    await expectMyTurn(page, 30000);
    await expectOpeningDraws(page, 46);
    await expect
      .poll(async () =>
        (await playback(page)).filter(
          (track) => track.duration > 10 && track.state === "running",
        ),
      )
      .toMatchObject([{ volume: 32, audible: true }]);
  } finally {
    await surrenderAndClosePage(page);
  }
});
