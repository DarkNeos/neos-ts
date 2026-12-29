import { expect, type Page, test } from "@playwright/test";

import { mockLobbyResources } from "./helpers/lobbyResources";

type Packet = number[];

async function setup(page: Page) {
  await page.addInitScript(() => localStorage.setItem("neos.deckTour.seen", "1"));
  await page.route("**/ygopro-images-*/**", (route) => route.abort());
  await mockLobbyResources(page);
  await page.goto("/match");
  await expect(page.getByTestId("match-deck-select")).toBeVisible();
  await page.evaluate(async () => {
    await (await import("/src/ui/Layout/utils.ts")).initializeApp();
    const stores = await import("/src/stores/index.ts");
    const { initUIContainer } = await import("/src/container/compat.ts");
    const { ygopro } = await import("/src/api/index.ts");
    window.__packets = [];
    window.__closed = false;
    initUIContainer({
      isClosed: () => window.__closed,
      close: () => {},
      ws: {
        readyState: WebSocket.OPEN,
        send: (data: Uint8Array) => window.__packets.push([...data]),
      },
    });
    await stores.deckStore.reset();
    await stores.deckStore.add({
      deckName: "Deck A",
      main: [89631139],
      extra: [],
      side: [],
    });
    await stores.deckStore.add({
      deckName: "Deck B",
      main: [46986414],
      extra: [23995346],
      side: [15025844],
    });
    stores.deckStore.selectedDeckName = "Deck A";
    stores.roomStore.selfType = ygopro.StocTypeChange.SelfType.PLAYER1;
    stores.roomStore.players = [
      {
        name: "Me",
        isMe: true,
        state: ygopro.StocHsPlayerChange.State.NO_READY,
      },
      {
        name: "Opponent",
        isMe: false,
        state: ygopro.StocHsPlayerChange.State.NO_READY,
      },
    ];
  });
  await expect(page.getByTestId("match-deck-select")).toContainText("Deck A");
}

async function navigate(page: Page, path: string) {
  await page.evaluate((path) => {
    history.pushState({}, "", path);
    dispatchEvent(new PopStateEvent("popstate"));
  }, path);
}

async function packets(page: Page): Promise<Packet[]> {
  return page.evaluate(() => window.__packets as number[][]);
}

function decodeUpdate(packet: Packet) {
  const data = new DataView(Uint8Array.from(packet.slice(3)).buffer);
  const mainExtra = data.getUint32(0, true);
  const side = data.getUint32(4, true);
  const cards = Array.from({ length: mainExtra }, (_, index) =>
    data.getUint32(8 + index * 4, true),
  );
  const sideCards = Array.from({ length: side }, (_, index) =>
    data.getUint32(8 + (mainExtra + index) * 4, true),
  );
  return { mainExtra, side, cards, sideCards };
}

async function updates(page: Page) {
  return (await packets(page)).filter((packet) => packet[2] === 2);
}

async function roomPacket(page: Page, type: number, payload: number[]) {
  const wire = Buffer.alloc(payload.length + 3);
  wire.writeUInt16LE(payload.length + 1);
  wire[2] = type;
  Buffer.from(payload).copy(wire, 3);
  await page.evaluate(async (wire) => {
    const { default: dispatch } = await import(
      "/src/service/onSocketMessage.ts"
    );
    const { getUIContainer } = await import("/src/container/compat.ts");
    await dispatch(
      getUIContainer(),
      new MessageEvent("message", { data: Uint8Array.from(wire).buffer }),
    );
  }, [...wire]);
}

async function selectDeck(page: Page, deckName: string) {
  await page.getByTestId("waitroom-deck-select").click();
  await page.locator(`.neos-select-item-option[title="${deckName}"]`).click();
}

async function enterWaitingRoom(page: Page) {
  await setup(page);
  await navigate(page, "/waitroom");
  const preview = page.getByRole("region", { name: "当前出战卡组" });
  await expect(preview.getByRole("heading")).toHaveText("Deck A");
  return preview;
}

test("a waiting-room seat shows the shared deck preview and uploads a picker change", async ({
  page,
}) => {
  const preview = await enterWaitingRoom(page);
  await expect(preview.locator("dd")).toHaveText(["1", "0", "0"]);
  await expect(preview.getByRole("link")).toHaveAccessibleName(
    "卡组编辑 Deck A",
  );
  await expect(page.getByRole("button", { name: "卡组编辑" })).toBeVisible();
  await expect(page.getByTestId("waitroom-deck-select")).toContainText("Deck A");

  await expect.poll(async () => (await updates(page)).length).toBeGreaterThan(0);
  expect(decodeUpdate((await updates(page)).at(-1)!)).toEqual({
    mainExtra: 1,
    side: 0,
    cards: [89631139],
    sideCards: [],
  });

  await selectDeck(page, "Deck B");
  await expect(preview.getByRole("heading")).toHaveText("Deck B");
  await expect(preview.locator("dd")).toHaveText(["1", "1", "1"]);
  await expect.poll(async () => decodeUpdate((await updates(page)).at(-1)!).cards).toEqual([
    46986414,
    23995346,
  ]);
  expect(decodeUpdate((await updates(page)).at(-1)!).sideCards).toEqual([15025844]);
  await expect(page.getByTestId("waitroom-player-me")).toHaveAttribute(
    "data-player-name",
    "Me",
  );
});

test("editing and saving the deck returns to the same seat and uploads the new cards", async ({
  page,
}) => {
  const preview = await enterWaitingRoom(page);
  await page.getByTestId("waitroom-ready-toggle").click();
  await roomPacket(page, 0x21, [9]); // The server confirms this seat is READY.
  await expect(page.getByTestId("waitroom-player-me")).toHaveAttribute(
    "data-player-ready",
    "true",
  );
  const beforeEdit = (await packets(page)).length;
  await preview.getByRole("link").click();
  await expect(page).toHaveURL(/\/build$/);
  await expect(page.getByTestId("deck-editor-header")).toBeVisible();
  await expect(page.getByTestId("deck-return-room")).toBeVisible();
  // Opening the editor from a READY seat withdraws readiness immediately.
  await expect
    .poll(async () => (await packets(page)).slice(beforeEdit).some((p) => p[2] === 35))
    .toBe(true);
  await roomPacket(page, 0x21, [10]); // The server acknowledges NO_READY.

  const name = page.getByPlaceholder("请输入卡组名字");
  await expect(name).toHaveValue("Deck A");
  await name.fill("候场卡组");
  await expect(page.getByTestId("deck-save-status")).toHaveText("未保存的修改");
  const mainCard = page.locator(
    '[data-testid="deck-zone"][data-deck-zone="main"] [data-testid="deck-card"]',
  );
  await expect(mainCard).toHaveCount(1);
  await mainCard.first().click({ button: "right" });
  await expect(mainCard).toHaveCount(0);
  await page.getByTestId("deck-search-input").fill("黑魔术师");
  await page.getByTestId("deck-search-submit").click();
  const result = page.locator(
    '[data-testid="deck-card"][data-card-source="search"][data-card-code="46986414"]',
  );
  await expect(result.first()).toBeVisible();
  await result.first().click({ button: "right" });
  await expect(mainCard).toHaveCount(1);
  await expect(mainCard.first()).toHaveAttribute("data-card-code", "46986414");

  await page.getByTestId("deck-save").click();
  await expect(page.getByTestId("deck-save-status")).toHaveText("本地卡组");
  await page.getByTestId("deck-return-room").click();
  await expect(page).toHaveURL(/\/waitroom$/);
  const returned = page.getByRole("region", { name: "当前出战卡组" });
  await expect(returned.getByRole("heading")).toHaveText("候场卡组");
  await expect(returned.locator("dd")).toHaveText(["1", "0", "0"]);
  await expect(page.getByTestId("waitroom-player-me")).toHaveAttribute(
    "data-player-name",
    "Me",
  );
  await expect.poll(async () => decodeUpdate((await updates(page)).at(-1)!).cards).toEqual([
    46986414,
  ]);
  await expect(page.getByTestId("waitroom-deck-select")).toContainText("候场卡组");
});

test("a ready seat withdraws readiness before uploading the changed waiting deck", async ({
  page,
}) => {
  await enterWaitingRoom(page);
  await expect.poll(async () => (await updates(page)).length).toBeGreaterThan(0);
  await roomPacket(page, 0x21, [9]);
  await expect(page.getByTestId("waitroom-player-me")).toHaveAttribute(
    "data-player-ready",
    "true",
  );
  await selectDeck(page, "Deck B");
  await expect.poll(async () => (await packets(page)).at(-1)![2]).toBe(35);
  await roomPacket(page, 0x21, [10]); // The server acknowledges NO_READY.
  await expect.poll(async () => decodeUpdate((await updates(page)).at(-1)!).cards).toEqual([
    46986414,
    23995346,
  ]);
  await page.getByTestId("waitroom-ready-toggle").click();
  expect((await packets(page)).at(-1)![2]).toBe(34);
});

async function stageChange(page: Page, stage: "hand" | "tpH" | "duel") {
  await page.evaluate(async (stage) => {
    const { getUIContainer } = await import("/src/container/compat.ts");
    if (stage === "hand") {
      const { default: selectHand } = await import(
        "/src/service/mora/selectHand.ts"
      );
      selectHand(getUIContainer(), {
        msg: "stoc_select_hand",
        stoc_select_hand: {},
      });
    } else if (stage === "tpH") {
      const { default: selectTp } = await import(
        "/src/service/mora/selectTp.ts"
      );
      selectTp(getUIContainer(), {
        msg: "stoc_select_tp",
        stoc_select_tp: {},
      });
    } else {
      const { roomStore, RoomStage } = await import("/src/stores/index.ts");
      roomStore.stage = RoomStage.DUEL_START;
    }
  }, stage);
}

test("returning after the room moved to hand selection keeps the new state and sends no deck", async ({
  page,
}) => {
  const preview = await enterWaitingRoom(page);
  await preview.getByRole("link").click();
  await expect(page).toHaveURL(/\/build$/);
  await expect(page.getByTestId("deck-editor-header")).toBeVisible();
  await page.getByPlaceholder("请输入卡组名字").fill("未生效的改名");
  await page.getByTestId("deck-save").click();
  await expect(page.getByTestId("deck-save-status")).toHaveText("本地卡组");
  const beforeStage = (await packets(page)).length;
  await stageChange(page, "hand");
  await page.getByTestId("deck-return-room").click();
  await expect(page).toHaveURL(/\/waitroom$/);
  await expect(page.getByTestId("waitroom-start")).toHaveText(/请猜拳/);
  const readOnly = page.getByRole("region", { name: "当前出战卡组" });
  await expect(readOnly).toBeVisible();
  await expect(readOnly.getByRole("link")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "卡组编辑" })).toHaveCount(0);
  expect((await packets(page)).slice(beforeStage).some((p) => p[2] === 2 || p[2] === 35)).toBe(
    false,
  );
});

test("returning after turn selection shows that choice and sends no deck", async ({
  page,
}) => {
  const preview = await enterWaitingRoom(page);
  await preview.getByRole("link").click();
  await expect(page.getByTestId("deck-editor-header")).toBeVisible();
  await page.getByPlaceholder("请输入卡组名字").fill("未生效的改名");
  await page.getByTestId("deck-save").click();
  await expect(page.getByTestId("deck-save-status")).toHaveText("本地卡组");
  const beforeStage = (await packets(page)).length;
  await stageChange(page, "tpH");
  await page.getByTestId("deck-return-room").click();
  await expect(page).toHaveURL(/\/waitroom$/);
  await expect(page.getByTestId("waitroom-start")).toHaveText(/请选择先后手/);
  const readOnly = page.getByRole("region", { name: "当前出战卡组" });
  await expect(readOnly).toBeVisible();
  await expect(readOnly.getByRole("link")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "卡组编辑" })).toHaveCount(0);
  expect((await packets(page)).slice(beforeStage).some((p) => p[2] === 2 || p[2] === 35)).toBe(
    false,
  );
});

test("returning after the duel started follows the duel instead of submitting the edit", async ({
  page,
}) => {
  const preview = await enterWaitingRoom(page);
  await preview.getByRole("link").click();
  await expect(page.getByTestId("deck-editor-header")).toBeVisible();
  await page.getByPlaceholder("请输入卡组名字").fill("未生效的改名");
  await page.getByTestId("deck-save").click();
  await expect(page.getByTestId("deck-save-status")).toHaveText("本地卡组");
  const beforeStage = (await packets(page)).length;
  await stageChange(page, "duel");
  await page.getByTestId("deck-return-room").click();
  await expect(page).toHaveURL(/\/duel$/);
  expect((await packets(page)).slice(beforeStage).some((p) => p[2] === 2 || p[2] === 35)).toBe(
    false,
  );
});

test("a released seat hides the edit entry and cannot submit the saved edit", async ({
  page,
}) => {
  const preview = await enterWaitingRoom(page);
  await preview.getByRole("link").click();
  await expect(page.getByTestId("deck-editor-header")).toBeVisible();
  await page.getByPlaceholder("请输入卡组名字").fill("未生效的改名");
  await page.getByTestId("deck-save").click();
  await expect(page.getByTestId("deck-save-status")).toHaveText("本地卡组");
  const beforeLeave = (await packets(page)).length;
  await roomPacket(page, 0x21, [11]); // pos 0 leaves the seat.
  await page.getByTestId("deck-return-room").click();
  await expect(page).toHaveURL(/\/waitroom$/);
  await expect(page.getByRole("region", { name: "当前出战卡组" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "卡组编辑" })).toHaveCount(0);
  expect((await packets(page)).slice(beforeLeave).some((p) => p[2] === 2 || p[2] === 35)).toBe(
    false,
  );
});

test("disconnecting while editing returns to the disconnected waiting page", async ({
  page,
}) => {
  const preview = await enterWaitingRoom(page);
  await preview.getByRole("link").click();
  await expect(page.getByTestId("deck-editor-header")).toBeVisible();
  await page.getByPlaceholder("请输入卡组名字").fill("未生效的改名");
  await page.getByTestId("deck-save").click();
  await expect(page.getByTestId("deck-save-status")).toHaveText("本地卡组");
  const beforeClose = (await packets(page)).length;
  await page.evaluate(() => {
    window.__closed = true;
  });
  await page.getByTestId("deck-return-room").click();
  await expect(page).toHaveURL(/\/waitroom$/);
  await expect(page.getByText("尚未加入房间。请从决斗大厅进入对局。")).toBeVisible();
  expect((await packets(page)).slice(beforeClose).some((p) => p[2] === 2 || p[2] === 35)).toBe(
    false,
  );
});

test("a rejected deck keeps the existing server message and does not ready the seat", async ({
  page,
}) => {
  await enterWaitingRoom(page);
  await page.getByTestId("waitroom-ready-toggle").click();
  expect((await packets(page)).at(-1)![2]).toBe(34);
  const error = Buffer.alloc(8);
  error.writeUInt32LE(2, 0); // DECKERROR
  error.writeUInt32LE(0x10000001, 4); // LFLIST | card 1
  await roomPacket(page, 2, [...error]);
  const errorNotice = page.getByRole("alert").filter({ hasText: "卡组非法" });
  await expect(errorNotice).toContainText("请更换或编辑卡组，然后重新准备。");
  await expect(errorNotice).toContainText("数量不符合禁限卡表");
  await page.screenshot({
    path: test.info().outputPath("rejected.png"),
    animations: "disabled",
  });
  await expect(page.getByTestId("waitroom-player-me")).toHaveAttribute(
    "data-player-ready",
    "false",
  );
  // An unchanged trip through the editor must retain the reason.
  await page.getByRole("button", { name: "卡组编辑" }).click();
  await page.getByTestId("deck-return-room").click();
  await expect(errorNotice).toBeVisible();
  await selectDeck(page, "Deck B");
  await expect(errorNotice).toHaveCount(0);
  await page.getByTestId("waitroom-ready-toggle").click();
  expect(decodeUpdate((await updates(page)).at(-1)!).cards).toEqual([
    46986414, 23995346,
  ]);
  await roomPacket(page, 0x21, [9]);
  await expect(page.getByTestId("waitroom-player-me")).toHaveAttribute(
    "data-player-ready",
    "true",
  );
  await expect(page).toHaveURL(/\/waitroom$/);
});

test("a late rejection of the previous ready attempt cannot mark the next deck invalid", async ({
  page,
}) => {
  await enterWaitingRoom(page);
  const toggle = page.getByTestId("waitroom-ready-toggle");
  await toggle.click();
  await selectDeck(page, "Deck B");
  await expect.poll(async () => decodeUpdate((await updates(page)).at(-1)!).cards).toEqual([
    46986414, 23995346,
  ]);
  const rejected = [2, 0, 0, 0, 1, 0, 0, 0x60];
  await roomPacket(page, 0x21, [10]); // NO_READY can precede the reason.
  await roomPacket(page, 2, rejected);
  await expect(page.getByText(/请更换或编辑卡组/)).toHaveCount(0);
  // Both attempts can be in flight before the first rejection comes back.
  await toggle.click();
  await selectDeck(page, "Deck A");
  await toggle.click();
  await roomPacket(page, 2, rejected);
  await expect(page.getByText(/请更换或编辑卡组/)).toHaveCount(0);
  await roomPacket(page, 2, rejected);
  await expect(page.getByText(/请更换或编辑卡组/)).toBeVisible();
});

test("switching back to A cannot revive an old rejection of A", async ({ page }) => {
  await enterWaitingRoom(page);
  const toggle = page.getByTestId("waitroom-ready-toggle");
  await toggle.click();
  await selectDeck(page, "Deck B");
  await selectDeck(page, "Deck A");
  await toggle.click();
  await roomPacket(page, 2, [2, 0, 0, 0, 1, 0, 0, 0x60]);
  await expect(page.getByText(/主卡组数量应/)).toHaveCount(0);
  await roomPacket(page, 2, [2, 0, 0, 0, 16, 0, 0, 0x70]);
  await expect(page.getByText(/额外卡组数量应/)).toBeVisible();
});

test("a previous READY does not discard the next rejection", async ({ page }) => {
  await enterWaitingRoom(page);
  const toggle = page.getByTestId("waitroom-ready-toggle");
  await toggle.click();
  await selectDeck(page, "Deck B");
  await toggle.click();
  await roomPacket(page, 0x21, [9]);
  await roomPacket(page, 0x21, [10]);
  await roomPacket(page, 2, [2, 0, 0, 0, 1, 0, 0, 0x60]);
  await expect(page.getByText(/主卡组数量应/)).toBeVisible();
});

test("Koishi checks passive uploads before the explicit ready attempt", async ({ page }) => {
  await setup(page);
  await page.evaluate(async () => {
    const { useConfig } = await import("/src/config/index.ts");
    const { getUIContainer } = await import("/src/container/compat.ts");
    const server = useConfig().servers.find((item) => item.name === "koishi")!;
    Object.assign(getUIContainer().conn.ws!, { url: `wss://${server.ip}:${server.port}/` });
  });
  await navigate(page, "/waitroom");
  await expect.poll(async () => (await updates(page)).length).toBe(1);
  await selectDeck(page, "Deck B");
  await page.getByTestId("waitroom-ready-toggle").click();
  await expect.poll(async () => (await updates(page)).length).toBe(3);
  // A's automatic upload was rejected. B's automatic upload and manual
  // attempt each have their own result, even if queued before A's reply.
  await roomPacket(page, 0x21, [10]);
  await roomPacket(page, 2, [2, 0, 0, 0, 1, 0, 0, 0x60]);
  await roomPacket(page, 0x21, [10]);
  await expect(page.getByText(/主卡组数量应/)).toHaveCount(0);
  await roomPacket(page, 0x21, [10]);
  await roomPacket(page, 2, [2, 0, 0, 0, 16, 0, 0, 0x70]);
  await roomPacket(page, 0x21, [10]);
  await expect(page.getByText(/额外卡组数量应/)).toBeVisible();
  await roomPacket(page, 0x21, [10]);
  await roomPacket(page, 2, [2, 0, 0, 0, 16, 0, 0, 0x80]);
  await expect(page.getByText(/副卡组数量应/)).toBeVisible();
});

test("a custom server's first passive rejection identifies implicit checks", async ({ page }) => {
  await enterWaitingRoom(page);
  await roomPacket(page, 2, [2, 0, 0, 0, 1, 0, 0, 0x60]);
  await expect(page.getByText(/主卡组数量应/)).toBeVisible();
  await selectDeck(page, "Deck B");
  await page.getByTestId("waitroom-ready-toggle").click();
  await roomPacket(page, 0x21, [9]);
  await roomPacket(page, 0x21, [10]);
  await roomPacket(page, 2, [2, 0, 0, 0, 16, 0, 0, 0x70]);
  await expect(page.getByText(/额外卡组数量应/)).toBeVisible();
  await expect(page.getByText(/上一次校验结果/)).toHaveCount(0);
});

test("overlapping checks on an unknown server do not pin A's error to B", async ({ page }) => {
  await enterWaitingRoom(page);
  await selectDeck(page, "Deck B");
  await page.getByTestId("waitroom-ready-toggle").click();
  await roomPacket(page, 2, [2, 0, 0, 0, 1, 0, 0, 0x60]);
  await expect(page.getByText(/上一次校验结果.*主卡组数量应/)).toBeVisible();
  await roomPacket(page, 2, [2, 0, 0, 0, 16, 0, 0, 0x70]);
  await expect(page.getByText(/主卡组数量应/)).toHaveCount(0);
  await expect(page.getByText(/额外卡组数量应/)).toBeVisible();
  await roomPacket(page, 2, [2, 0, 0, 0, 16, 0, 0, 0x80]);
  await expect(page.getByText(/额外卡组数量应/)).toHaveCount(0);
  await expect(page.getByText(/副卡组数量应/)).toBeVisible();
});

test("a manual takeover hides the old error without a passive upload", async ({ page }) => {
  await setup(page);
  await page.evaluate(async () => {
    const { roomStore } = await import("/src/stores/index.ts");
    roomStore.deferDeckUpload = true;
  });
  await navigate(page, "/waitroom");
  await page.getByTestId("waitroom-ready-toggle").click();
  await roomPacket(page, 2, [2, 0, 0, 0, 1, 0, 0, 0x60]);
  await expect(page.getByText(/主卡组数量应/)).toBeVisible();
  await selectDeck(page, "Deck B");
  await expect(page.getByText(/请更换或编辑卡组/)).toHaveCount(0);
  await selectDeck(page, "Deck A");
  await expect(page.getByText(/请更换或编辑卡组/)).toHaveCount(0);
  expect(await updates(page)).toHaveLength(1);
});

test("a failed passive upload cannot revive the previous error after switching back", async ({ page }) => {
  await enterWaitingRoom(page);
  await page.getByTestId("waitroom-ready-toggle").click();
  await roomPacket(page, 2, [2, 0, 0, 0, 1, 0, 0, 0x60]);
  const message = page.getByText(/主卡组数量应/);
  await expect(message).toBeVisible();
  const sent = (await updates(page)).length;
  await page.evaluate(() => {
    Object.defineProperty(navigator, "onLine", { configurable: true, value: false });
  });
  await selectDeck(page, "Deck B");
  await expect(message).toHaveCount(0);
  await page.evaluate(() => {
    Reflect.deleteProperty(navigator, "onLine");
    window.dispatchEvent(new Event("online"));
  });
  await selectDeck(page, "Deck A");
  await expect(message).toHaveCount(0);
  expect(await updates(page)).toHaveLength(sent);
  await page.getByTestId("waitroom-ready-toggle").click();
  await roomPacket(page, 2, [2, 0, 0, 0, 16, 0, 0, 0x70]);
  await expect(page.getByText(/额外卡组数量应/)).toBeVisible();
  await expect(message).toHaveCount(0);
});

test("a failed ready send leaves no missing reply ahead of a retry", async ({ page }) => {
  await enterWaitingRoom(page);
  await expect.poll(async () => (await updates(page)).length).toBe(1);
  await page.evaluate(async () => {
    const { getUIContainer } = await import("/src/container/compat.ts");
    const ws = getUIContainer().conn.ws!;
    const send = ws.send.bind(ws);
    ws.send = (data) => {
      send(data);
      ws.send = send;
      // Simulate loss of connectivity between UPDATE_DECK and HS_READY.
      Object.defineProperty(navigator, "onLine", { configurable: true, value: false });
    };
  });
  const toggle = page.getByTestId("waitroom-ready-toggle");
  await toggle.click();
  expect((await packets(page)).at(-1)![2]).toBe(2);
  await page.evaluate(() => {
    Reflect.deleteProperty(navigator, "onLine");
    window.dispatchEvent(new Event("online"));
  });
  await selectDeck(page, "Deck B");
  await toggle.click();
  expect((await packets(page)).at(-1)![2]).toBe(34);
  await roomPacket(page, 2, [2, 0, 0, 0, 1, 0, 0, 0x60]);
  await expect(page.getByText(/主卡组数量应/)).toBeVisible();
});

test("only deck errors ask the player to switch decks", async ({ page }) => {
  await enterWaitingRoom(page);
  await roomPacket(page, 2, [4, 0, 0, 0, 0, 0, 0, 0]); // VERSIONERROR
  await expect(page.getByText(/版本不匹配/)).toBeVisible();
  await expect(page.getByText(/请更换或编辑卡组/)).toHaveCount(0);
  await page.getByTestId("waitroom-ready-toggle").click();
  await roomPacket(page, 2, [2, 0, 0, 0, 1, 0, 0, 0x60]); // Main Deck count
  await expect(page.getByText(/请更换或编辑卡组/)).toBeVisible();
  await roomPacket(page, 0x21, [9]); // READY clears the rejection.
  await expect(page.getByText(/请更换或编辑卡组/)).toHaveCount(0);
});

test.describe("narrow waiting room", () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

  test("the deck shelf and edit entry are usable on a phone", async ({ page }) => {
    await enterWaitingRoom(page);
    const preview = page.getByRole("region", { name: "当前出战卡组" });
    await expect(preview).toBeVisible();
    await expect.poll(async () => (await preview.boundingBox())?.width ?? 0).toBeGreaterThan(0);
    await preview.scrollIntoViewIfNeeded();
    const box = (await preview.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(390);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      390,
    );
    const editButton = page.getByRole("button", { name: "卡组编辑" });
    await editButton.scrollIntoViewIfNeeded();
    await editButton.tap();
    await expect(page).toHaveURL(/\/build$/);
    const back = page.getByTestId("deck-return-room");
    await expect(back).toBeVisible();
    await back.tap();
    await expect(page).toHaveURL(/\/waitroom$/);
    await expect(page.getByRole("region", { name: "当前出战卡组" })).toBeVisible();
  });
});
test("switching waiting deck then editing and saving succeeds", async ({ page }) => {
  await enterWaitingRoom(page);
  await selectDeck(page, "Deck B");
  await expect(page.getByRole("region", { name: "当前出战卡组" }).getByRole("heading")).toHaveText("Deck B");
  await page.getByRole("region", { name: "当前出战卡组" }).getByRole("link").click();
  await expect(page.getByTestId("deck-editor-header")).toBeVisible();
  await expect(page.getByPlaceholder("请输入卡组名字")).toHaveValue("Deck B");
  await page.getByPlaceholder("请输入卡组名字").fill("候场卡组");
  await page.getByTestId("deck-save").click();
  await expect(page.getByTestId("deck-save-status")).toHaveText("本地卡组");
});
