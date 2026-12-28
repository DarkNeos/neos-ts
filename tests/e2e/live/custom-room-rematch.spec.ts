import { readFile } from "node:fs/promises";

import { expect, type Page, test } from "@playwright/test";
import { readYrp3dPackets } from "ygopro-yrp3d-encode";

import {
  MSG_START,
  MSG_WIN,
} from "../../../src/api/ocgcore/ocgAdapter/protoDecl";
import {
  completeDuelStartSelections,
  createCustomRoom,
  expectDuelStarted,
  installOnlyLiveDeck,
  LIVE_E2E_ENABLED,
} from "../helpers/live";
import { mockLobbyResources } from "../helpers/lobbyResources";

async function client(page: Page, playerName: string, roomPassword: string) {
  await mockLobbyResources(page);
  await installOnlyLiveDeck(page, {
    deckName: "Rematch",
    main: Array(40).fill(89631139),
    extra: [],
    side: [],
  });
  await createCustomRoom(page, { playerName, roomPassword });
}

async function seat(page: Page, host: boolean, opponent: string) {
  await expect(page).toHaveURL(/\/waitroom/, { timeout: 60000 });
  await expect(page.getByTestId("waitroom-start")).toHaveAttribute(
    "data-room-is-host",
    String(host),
  );
  await expect(page.getByTestId("waitroom-player-op")).toHaveAttribute(
    "data-player-name",
    opponent,
  );
  await expect(page.getByTestId("waitroom-ready-toggle")).toHaveAttribute(
    "data-player-ready",
    "false",
  );
}

async function play(host: Page, guest: Page, round: number) {
  await Promise.all(
    [host, guest].map(async (page) => {
      await page.getByTestId("waitroom-ready-toggle").click();
      await expect(page.getByTestId("waitroom-player-me")).toHaveAttribute(
        "data-player-ready",
        "true",
      );
    }),
  );
  await host.getByTestId("waitroom-start").click();
  await Promise.all([
    completeDuelStartSelections(host, { mora: "rock", tp: "first" }),
    completeDuelStartSelections(guest, { mora: "scissors", tp: "second" }),
  ]);
  for (const page of [host, guest]) {
    await expectDuelStarted(page);
    await expect(page.getByTestId("duel-phase-turn")).toHaveText(/TURN 1/);
    await expect(page.getByTestId("duel-player-life").first()).toHaveAttribute(
      "data-life",
      "6000",
    );
  }
  await host.screenshot({ path: test.info().outputPath(`game-${round}.png`) });
  const loser = round === 1 ? guest : host;
  await loser.getByTestId("duel-surrender").click();
  await loser.getByTestId("duel-surrender-confirm").last().click();
  for (const page of [host, guest]) {
    await expect(page.getByTestId("duel-end-modal")).toHaveAttribute(
      "data-duel-result",
      page === loser ? "defeated" : "win",
    );
  }
}

async function save(page: Page) {
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "保存录像", exact: true }).click();
  const records = readYrp3dPackets(
    await readFile(await (await download).path()),
  );
  expect(records.filter(({ type }) => type === MSG_START)).toHaveLength(1);
  const results = records.filter(({ type }) => type === MSG_WIN);
  expect(results).toHaveLength(1);
  return results[0].payload[0];
}

test("Koishi returns both players to a fresh room even when the guest finishes first", async ({
  browser,
  page: host,
}) => {
  test.skip(!LIVE_E2E_ENABLED);
  test.setTimeout(240000);
  const guest = await browser.newPage({
    baseURL: process.env.PLAYWRIGHT_BASE_URL,
  });
  const suffix = Date.now().toString(36).slice(-6);
  const code = "NC,LP6000#r" + suffix;
  const hostName = "Neos-Host";
  const guestName = "Neos-Guest";
  try {
    await client(host, hostName, code);
    await client(guest, guestName, code);
    await seat(host, true, guestName);
    await seat(guest, false, hostName);
    await play(host, guest, 1);
    await guest.getByRole("button", { name: "不保存", exact: true }).click();
    await guest.getByRole("button", { name: "返回候场" }).click();
    await expect(guest.getByTestId("rematch-status")).toContainText("等待房主");
    await guest.screenshot({ path: test.info().outputPath("waiting.png") });
    // Leave the visitor waiting past the first room-list retry.
    await guest.waitForTimeout(3500);
    await expect(guest.getByTestId("rematch-status")).toContainText("等待房主");
    const first = await save(host);
    await host.getByRole("button", { name: "返回候场" }).click();
    await seat(host, true, guestName);
    await seat(guest, false, hostName);
    await host.screenshot({ path: test.info().outputPath("host.png") });
    await guest.screenshot({ path: test.info().outputPath("guest.png") });
    await play(host, guest, 2);
    await host.screenshot({ path: test.info().outputPath("result.png") });
    const second = await save(host);
    expect([first, second]).toEqual([0, 1]);
    await guest.getByRole("button", { name: "不保存", exact: true }).click();
    for (const page of [host, guest]) {
      await page.getByRole("button", { name: "返回大厅" }).click();
      await expect(page).toHaveURL(/\/match$/);
    }
  } finally {
    await guest.close();
  }
});
