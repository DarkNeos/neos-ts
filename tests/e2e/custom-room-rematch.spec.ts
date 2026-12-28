import { expect, type Page, test, type WebSocketRoute } from "@playwright/test";
import * as wire from "ygopro-msg-encode";

import { defaultOptions } from "../../src/api/mycard/options";
import {
  getCreateRoomPasswd,
  getJoinRoomPasswd,
  getPrivateRoomID,
} from "../../src/api/mycard/room";
import { mockLobbyResources } from "./helpers/lobbyResources";

const game = (msg: wire.YGOProMsgBase) =>
  new wire.YGOProStocGameMsg().fromPartial({ msg }).toFullPayload();
const start = Buffer.concat([
  new wire.YGOProStocDuelStart().toFullPayload(),
  game(
    new wire.YGOProMsgStart().fromPartial({
      playerType: 0,
      duelRule: 5,
      startLp0: 6000,
      startLp1: 6000,
      player0: { deckCount: 40, extraCount: 0 },
      player1: { deckCount: 40, extraCount: 0 },
    }),
  ),
]);
const win = game(new wire.YGOProMsgWin().fromPartial({ player: 0, type: 4 }));
const end = new wire.YGOProStocDuelEnd().toFullPayload();
function seats(mode: number, type: number) {
  return Buffer.concat([
    new wire.YGOProStocJoinGame()
      .fromPartial({ info: { mode, start_lp: 6000 } })
      .toFullPayload(),
    new wire.YGOProStocTypeChange().fromPartial({ type }).toFullPayload(),
    ...(mode === 2
      ? ["Host", "Partner", "Guest", "Other"]
      : ["Host", "Guest"]
    ).map((name, pos) =>
      new wire.YGOProStocHsPlayerEnter()
        .fromPartial({ name, pos })
        .toFullPayload(),
    ),
  ]);
}

const matches = { match: "M,LP6000#test", tag: "M,T,LP6000#test" };
type Entry = "host" | "guest" | "queue" | "408" | "1103" | keyof typeof matches;
async function setup(
  page: Page,
  entry: Entry,
  reply?: (ws: WebSocketRoute, n: number) => void,
) {
  await mockLobbyResources(page);
  let server: WebSocketRoute;
  let secrets = 0;
  const joins: string[] = [];
  const uploads: number[] = [];
  await page.route("**/accounts/authUser", (route) =>
    route.fulfill({ json: { u16Secret: ++secrets } }),
  );
  await page.route("**/ygopro/match?*", (route) =>
    route.fulfill({
      json: { address: "tiramisu.moenext.com", port: 8911, password: "ranked" },
    }),
  );
  const classic = entry === "408" || entry === "1103";
  const roomSocket = classic
    ? /koishi.*:1408|ws\.ocg1103nexus\.com\/neos/
    : /tiramisu.*:(7912|8912)|koishi.*:7211/;
  await page.routeWebSocket(roomSocket, (ws) => {
    ws.onMessage((bytes) => {
      const packet = Buffer.from(bytes);
      if (packet[2] === wire.YGOProCtosUpdateDeck.identifier)
        uploads.push(joins.length);
      if (packet[2] !== wire.YGOProCtosJoinGame.identifier) return;
      joins.push(
        new wire.YGOProCtosJoinGame().fromPayload(packet.subarray(3)).pass,
      );
      server = ws;
      if (joins.length > 1 && reply) return reply(ws, joins.length);
      ws.send(
        seats(
          entry === "match" ? 1 : entry === "tag" ? 2 : 0,
          entry === "guest" || classic ? 1 : 16,
        ),
      );
    });
  });
  await page.goto("/match", { waitUntil: "domcontentloaded" });
  await expect(page.getByTestId("match-mode-custom-room")).toBeVisible();
  if (classic) {
    await page.getByTestId("match-mode-classic").click();
    await page.getByTestId("classic-" + entry).click();
    await page.getByTestId("match-modal-player").fill("Guest");
    await page.getByTestId("match-modal-password").fill("LP6000#test");
    await page.getByTestId("match-modal-join").click();
  } else if (entry === "match" || entry === "tag") {
    await page.getByTestId("match-mode-custom-room").click();
    await page.getByTestId("match-modal-player").fill("Host");
    await page.getByTestId("match-modal-password").fill(matches[entry]);
    await page.getByTestId("match-modal-join").click();
  } else {
    await page.evaluate(async (guest) => {
      const { initializeApp } = await import("/src/ui/Layout/utils.ts");
      await initializeApp();
      const { accountStore } = await import("/src/stores/index.ts");
      accountStore.login({
        id: 123,
        username: guest ? "Guest" : "Host",
        name: "Test",
        email: "",
        token: "fixture",
        external_id: 123,
        avatar_url: "",
      });
    }, entry === "guest");
    if (entry === "queue")
      await page.getByText("MC竞技匹配", { exact: true }).click();
    else {
      await page.getByTestId("match-mode-mc-custom-room").click();
      if (entry === "guest") {
        await page.getByRole("tab", { name: "加入私密房间" }).click();
        await page
          .getByPlaceholder("在这输入你朋友的私密房间密码")
          .fill("12345");
        await page.getByRole("button", { name: "加入私密房间" }).click();
      } else {
        await page.getByTestId("mc-room-advanced-toggle").click();
        await page.getByTestId("mc-room-start_lp").fill("6000");
        await page.getByTestId("mc-room-mode").click();
        await page
          .locator(".neos-select-item-option")
          .filter({ hasText: "单局模式" })
          .click();
        await page.getByTestId("mc-room-create").click();
      }
    }
  }
  await expect(page.getByTestId("waitroom-ready-toggle")).toBeVisible();
  server!.send(start);
  await expect(page).toHaveURL(/\/duel/);
  return { server: server!, joins, uploads, secretCount: () => secrets };
}
async function skip(page: Page, server: WebSocketRoute, side = false) {
  server.send(
    Buffer.concat([
      win,
      side ? new wire.YGOProStocChangeSide().toFullPayload() : end,
    ]),
  );
  await expect(page.getByTestId("duel-end-modal")).toBeVisible();
  if (!side) await server.close();
  await page.getByRole("button", { name: "不保存", exact: true }).click();
}

for (const entry of ["408", "1103"] as const) {
  test(`a ${entry} guest rejoins by room code without querying a room menu`, async ({
    page,
  }) => {
    const { server, joins } = await setup(page, entry);
    await skip(page, server);
    await page.getByRole("button", { name: "返回候场" }).click();
    await expect.poll(() => joins.length).toBeGreaterThan(1);
    expect(joins).toEqual(["LP6000#test", "LP6000#test"]);
    await expect(page).toHaveURL(/\/waitroom/);
    await expect(page.getByTestId("waitroom-start")).toHaveAttribute(
      "data-room-is-host",
      "false",
    );
  });
}

for (const entry of ["host", "guest"] as const) {
  test(`MyCard ${entry} refreshes the private handshake and discards a stale room`, async ({
    page,
  }) => {
    const { server, joins, secretCount } = await setup(page, entry, (ws, n) => {
      if (n === 2) ws.send(Buffer.concat([seats(0, 7), start, win, end]));
      else ws.send(seats(0, entry === "host" ? 16 : 1));
    });
    await skip(page, server);
    await page.getByRole("button", { name: "返回候场" }).click();
    await expect(page).toHaveURL(/\/waitroom/);
    await expect(page.getByTestId("waitroom-start")).toHaveAttribute(
      "data-room-is-host",
      String(entry === "host"),
    );
    await expect(page.getByTestId("waitroom-ready-toggle")).toHaveAttribute(
      "data-player-ready",
      "false",
    );
    expect(joins).toHaveLength(3);
    expect(secretCount()).toBe(3);
    expect(joins).toEqual(
      [1, 2, 3].map((secret) =>
        entry === "host"
          ? getCreateRoomPasswd(
              { ...defaultOptions, mode: 0, start_lp: 6000 },
              String(getPrivateRoomID(123)),
              secret,
              true,
            )
          : getJoinRoomPasswd("12345", secret, true),
      ),
    );
    const counts = await page.evaluate(async () => {
      const { replayStore } = await import("/src/stores/index.ts");
      return replayStore.recordedGames;
    });
    expect(counts).toBe(0);
  });
}

test("a failed recreation is bounded and offers the lobby", async ({
  page,
}) => {
  const { server, joins } = await setup(page, "host", (ws) => void ws.close());
  await skip(page, server);
  await page.getByRole("button", { name: "返回候场" }).click();
  await expect(page.getByTestId("rematch-status")).toContainText(
    "未能回到原房间",
  );
  expect(joins).toHaveLength(6);
  await page.getByRole("button", { name: "返回大厅" }).click();
  await expect(page).toHaveURL(/\/match$/);
});

test("leaving while awaiting the host cancels further attempts", async ({
  page,
}) => {
  const { server, joins } = await setup(page, "guest", (ws) => void ws.close());
  await skip(page, server);
  await page.getByRole("button", { name: "返回候场" }).click();
  await expect.poll(() => joins.length).toBe(2);
  await page.getByRole("button", { name: "返回大厅" }).click();
  await expect(page).toHaveURL(/\/match$/);
  await page.waitForTimeout(3500);
  expect(joins).toHaveLength(2);
  await expect(page).toHaveURL(/\/match$/);
});

for (const entry of ["match", "tag"] as const) {
  test(`a ${entry} room continues through siding before a final DUEL_END`, async ({
    page,
  }) => {
    const { server, joins } = await setup(page, entry);
    await skip(page, server, true);
    await expect(page).toHaveURL(/\/side/);
    await expect(
      page.getByRole("heading", { name: "副卡组", exact: true }),
    ).toBeVisible();
    expect(joins).toHaveLength(1);
    server.send(start);
    await expect(page).toHaveURL(/\/duel/);
    await skip(page, server);
    await page.getByRole("button", { name: "返回候场" }).click();
    await expect(page).toHaveURL(/\/waitroom/);
    expect(joins).toEqual([matches[entry], matches[entry]]);
  });
}

test("ranked matchmaking keeps its lobby exit", async ({ page }) => {
  const { server, joins } = await setup(page, "queue");
  await skip(page, server);
  await expect(page).toHaveURL(/\/match$/);
  expect(joins).toHaveLength(1);
});

test("skipping before DUEL_END never uploads a deck to an old reconnect offer", async ({
  page,
}) => {
  const { server, joins, uploads } = await setup(page, "host", (ws, n) => {
    if (n === 2)
      ws.send(
        Buffer.from(
          new wire.YGOProStocChat()
            .fromPartial({
              player_type: wire.ChatColor.BABYBLUE,
              msg: "[Server]: You will be reconnected to your previous game. Please pick your previous deck.",
            })
            .toFullPayload(),
        ),
      );
    ws.send(seats(0, 16));
  });
  server.send(Buffer.from(win));
  await expect(page.getByTestId("duel-end-modal")).toBeVisible();
  await page.getByRole("button", { name: "不保存", exact: true }).click();
  await page.getByRole("button", { name: "返回候场" }).click();
  await page.waitForTimeout(1000);
  expect(joins).toHaveLength(1);
  await expect(page).toHaveURL(/\/waitroom/);
  expect(joins).toHaveLength(3);
  expect(uploads).not.toContain(2);
});
