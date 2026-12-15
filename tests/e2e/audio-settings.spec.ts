import { expect, type Route, test } from "@playwright/test";

import {
  expectOpeningDraws,
  observeAudio,
  openAudioSettings,
  playback,
} from "./helpers/audio";
import { duelCard } from "./helpers/live";
import { uploadReplay } from "./helpers/replay";

test.beforeEach(async ({ page }) => {
  await observeAudio(page);
  await page.goto("/match", { waitUntil: "domcontentloaded" });
  await openAudioSettings(page);
});

test("music starts without scene switching and follows saved volume after refresh", async ({
  page,
}) => {
  const music = page.getByRole("checkbox", { name: "开启音乐" });
  const effects = page.getByRole("checkbox", { name: "开启音效" });
  const volume = page.getByRole("slider", { name: "音乐音量" });
  await expect(music).not.toBeChecked();
  await expect(effects).not.toBeChecked();
  await expect(
    page.getByRole("checkbox", { name: "根据环境切换音乐" }),
  ).not.toBeChecked();
  await expect(volume).toHaveValue("0.7");
  await music.check();
  await expect
    .poll(() => playback(page))
    .toMatchObject([{ state: "running", volume: 70, audible: true }]);
  await volume.fill("0.32");
  await effects.check();
  await page.getByRole("slider", { name: "音效音量" }).fill("0.46");
  await expect
    .poll(() => playback(page))
    .toMatchObject([{ state: "running", volume: 32 }]);

  await page.reload({ waitUntil: "domcontentloaded" });
  await openAudioSettings(page);
  await expect(music).toBeChecked();
  await expect(effects).toBeChecked();
  await expect
    .poll(() => playback(page))
    .toMatchObject([{ state: "running", volume: 32, audible: true }]);
  await music.uncheck();
  await expect.poll(() => playback(page)).toMatchObject([{ state: "closed" }]);
  await expect(effects).toBeChecked();
});

test("opening draws follow the effects switch with music off", async ({
  page,
}) => {
  test.setTimeout(150000);
  const effects = page.getByRole("checkbox", { name: "开启音效" });
  const playOpening = async () => {
    await uploadReplay(page, "tests/e2e/fixtures/replays/1/replay.yrp3d");
    for (const controller of [0, 1]) {
      await expect(duelCard(page, { zone: "HAND", controller })).toHaveCount(5);
    }
  };
  await page.getByRole("slider", { name: "音效音量" }).fill("0.46");
  await effects.check();
  await playOpening();
  await expectOpeningDraws(page, 46);
  expect((await playback(page)).every((track) => track.volume === 46)).toBe(
    true,
  );

  await page.goto("/match", { waitUntil: "domcontentloaded" });
  await openAudioSettings(page);
  await effects.uncheck();
  await playOpening();
  await expect
    .poll(async () =>
      Number(
        await page
          .getByTestId("replay-toggle")
          .getAttribute("data-replay-index"),
      ),
    )
    .toBeGreaterThan(2);
  expect(await playback(page)).toEqual([]);
});

test("disabling music during loading keeps later clicks silent", async ({
  page,
}) => {
  const music = page.getByRole("checkbox", { name: "开启音乐" });
  const pending = Promise.withResolvers<Route>();
  await page.route("**/sound/BGM/**", (route) => pending.resolve(route), {
    times: 1,
  });
  await music.check();
  const request = await pending.promise;
  await music.uncheck();
  const completed = page.waitForResponse(request.request().url());
  await request.continue();
  await (await completed).finished();
  await page.getByRole("checkbox", { name: "开启音效" }).check();
  expect(await playback(page)).toEqual([]);
  await music.check();
  await expect
    .poll(() => playback(page))
    .toMatchObject([{ state: "running", audible: true }]);
});

test("disabling effects after leaving a replay discards the pending draw", async ({
  page,
}) => {
  test.setTimeout(120000);
  const effects = page.getByRole("checkbox", { name: "开启音效" });
  await effects.check();
  const pending = Promise.withResolvers<Route>();
  await page.route("**/sound/draw.wav", (route) => pending.resolve(route), {
    times: 1,
  });
  await uploadReplay(page, "tests/e2e/fixtures/replays/1/replay.yrp3d");
  const request = await pending.promise;
  // Stay in the same document so the delayed request survives navigation.
  await page.getByTestId("duel-leave").click();
  await openAudioSettings(page);
  await effects.uncheck();
  const previous = (await playback(page)).length;
  const completed = page.waitForResponse(
    (response) => response.request() === request.request(),
  );
  await request.continue();
  await (await completed).finished();
  await page.getByRole("checkbox", { name: "开启音乐" }).check();
  await expect
    .poll(async () =>
      (await playback(page)).some(
        (track) => track.duration > 10 && track.audible,
      ),
    )
    .toBe(true);
  expect((await playback(page)).slice(previous)).toHaveLength(1);
});
