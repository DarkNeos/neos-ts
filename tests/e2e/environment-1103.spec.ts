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

test("1103 selects the exact endpoint without leaking state", async ({
  page,
}) => {
  await openCustomRoom(page);
  const address = page.getByTestId("match-modal-server-address");
  const password = page.getByTestId("match-modal-password");
  const roomLabel = page.locator('label[for="match-password"]');

  await pick(page, "1103环境");
  await expect(address).toHaveValue("wss://ws.ocg1103nexus.com/neos");
  await expect(address).toHaveAttribute("readonly", "");
  await expect(roomLabel).toHaveText("房间密码(可选)");
  await expect(password).toHaveAttribute("placeholder", "房间密码(可选)");
  await expect(page.getByTestId("match-advanced-toggle")).toHaveAttribute(
    "aria-expanded",
    "false",
  );

  await password.fill("neos-1103-e2e");
  await pick(page, "408环境");
  await expect(address).toHaveValue("wss://koishi.momobako.com:1408/");
  await expect(roomLabel).toHaveText("房间密码(可选)");
  await expect(password).toHaveValue("");

  await pick(page, "1103环境");
  await expect(address).toHaveValue("wss://ws.ocg1103nexus.com/neos");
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
