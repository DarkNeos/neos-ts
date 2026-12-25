import { expect, type Page, test } from "@playwright/test";
import {
  YGOProCtosJoinGame,
  YGOProStocHsPlayerEnter,
  YGOProStocJoinGame,
  YGOProStocTypeChange,
} from "ygopro-msg-encode";

import { mockLobbyResources } from "./helpers/lobbyResources";

const joinIdentifier = YGOProCtosJoinGame.identifier;

async function pick(page: Page, label: string) {
  await page.getByTestId("match-modal-server").click();
  await page
    .locator(".neos-select-item-option")
    .filter({ hasText: label })
    .click();
}

async function openCustomRoom(page: Page) {
  await page.goto("/match", { waitUntil: "domcontentloaded" });
  await expect(page.getByTestId("match-mode-custom-room")).toBeVisible({
    timeout: 60000,
  });
  await page.getByTestId("match-mode-custom-room").click();
  await expect(page.getByTestId("match-modal-join")).toBeVisible();
}

function joinReply(name = "Host") {
  return Buffer.concat([
    new YGOProStocJoinGame().fromPartial({ info: { mode: 0 } }).toFullPayload(),
    new YGOProStocTypeChange().fromPartial({ type: 16 }).toFullPayload(),
    new YGOProStocHsPlayerEnter().fromPartial({ name, pos: 0 }).toFullPayload(),
  ]);
}

test.beforeEach(async ({ page }) => {
  await mockLobbyResources(page);
});

test("1103 selects the exact endpoint and shows its limits without leaking state", async ({
  page,
}) => {
  await openCustomRoom(page);
  const address = page.getByTestId("match-modal-server-address");
  const password = page.getByTestId("match-modal-password");
  const roomLabel = page.locator('label[for="match-password"]');
  const notice = page.getByTestId("match-1103-notice");

  await pick(page, "1103环境");
  await expect(address).toHaveValue("wss://ws.ocg1103nexus.com/neos");
  await expect(address).toHaveAttribute("readonly", "");
  await expect(notice).toBeVisible();
  await expect(notice).toContainText("2011 年 3 月 OCG 禁限表");
  await expect(notice).toContainText("大师规则 2");
  await expect(notice).toContainText("组卡器尚未接入");
  await expect(roomLabel).toHaveText("房间名（可选）");
  await expect(password).toHaveAttribute(
    "placeholder",
    "填写房间名创建或加入，留空由服务器安排",
  );
  await expect(page.getByTestId("match-advanced-toggle")).toHaveCount(0);

  await password.fill("neos-1103-e2e");
  await pick(page, "408环境");
  await expect(address).toHaveValue("wss://koishi.momobako.com:1408/");
  await expect(notice).toHaveCount(0);
  await expect(roomLabel).toHaveText("房间密码(可选)");
  await expect(password).toHaveValue("");

  await pick(page, "1103环境");
  await expect(address).toHaveValue("wss://ws.ocg1103nexus.com/neos");
  await expect(notice).toBeVisible();
  await expect(password).toHaveValue("");
});

test("1103 joins a real custom-room flow without the unverified AI control", async ({
  page,
}) => {
  const connections: string[] = [];
  const passwords: string[] = [];
  await page.routeWebSocket("wss://ws.ocg1103nexus.com/neos", (socket) => {
    connections.push(socket.url());
    socket.onMessage((data) => {
      const frame = Buffer.from(data);
      if (frame[2] !== joinIdentifier) return;
      passwords.push(
        new YGOProCtosJoinGame().fromPayload(frame.subarray(3)).pass,
      );
      socket.send(joinReply("Neos1103Host"));
    });
  });

  await openCustomRoom(page);
  await pick(page, "1103环境");
  await page.getByTestId("match-modal-player").fill("Neos1103Host");
  await page.getByTestId("match-modal-password").fill("neos-1103-room");
  await page.getByTestId("match-modal-join").click();

  await expect
    .poll(() => connections)
    .toEqual(["wss://ws.ocg1103nexus.com/neos"]);
  await expect.poll(() => passwords).toEqual(["neos-1103-room"]);
  await expect(page).toHaveURL(/\/waitroom/);
  await expect(page.getByTestId("waitroom-player-me")).toHaveAttribute(
    "data-player-name",
    "Neos1103Host",
  );
  const room = await page.evaluate(async () => {
    const { roomStore } = await import("/src/stores/index.ts");
    return {
      allowsRoomAI: roomStore.allowsRoomAI,
      allowSpectatorSwitch: roomStore.allowSpectatorSwitch,
      canAddAI: roomStore.canAddAI,
    };
  });
  expect(room).toEqual({
    allowsRoomAI: false,
    allowSpectatorSwitch: false,
    canAddAI: false,
  });
  await expect(page.getByRole("button", { name: "添加 AI" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "加入观战" })).toHaveCount(0);
});

test("deck editor explains that 1103 card data is not available", async ({
  page,
}) => {
  await page.goto("/build");
  await expect(page.getByTestId("build-1103-limitation")).toContainText(
    "1103 组卡尚未接入",
    { timeout: 60000 },
  );
  await expect(page.getByTestId("build-1103-limitation")).toContainText(
    "2011 年 3 月禁限表或旧效果文本",
  );
});
