import { expect, test } from "@playwright/test";

import { YGOProStocJoinGame } from "ygopro-msg-encode";

import { YgoProPacket } from "../../../src/api/ocgcore/ocgAdapter/packet";
import { LIVE_E2E_ENABLED } from "../helpers/live";
import { prepare1103 } from "../helpers/live1103";
import { mockLobbyResources } from "../helpers/lobbyResources";

test.skip(!LIVE_E2E_ENABLED, "Requires live classic servers.");

for (const [name, address, lflist, seconds] of [
  ["408", "wss://koishi.momobako.com:1408/", 1903781364, 240],
  ["1103", "wss://ws.ocg1103nexus.com/neos", 1944862801, 180],
] as const) {
  for (const advanced of [false, true]) {
    test(`live ${name} confirms ${
      advanced ? "match and ten minutes" : "plain room defaults"
    } from the lobby`, async ({ page, context }) => {
      test.setTimeout(120000);
      await mockLobbyResources(page);
      let reply: YGOProStocJoinGame["info"] | undefined;
      const receive = (frame: Buffer) => {
        for (const packet of YgoProPacket.deserialize(
          Uint8Array.from(frame).buffer,
        )) {
          if (packet.proto === YGOProStocJoinGame.identifier)
            reply = new YGOProStocJoinGame().fromPayload(packet.exData).info;
        }
      };
      page.on("websocket", (socket) => {
        if (socket.url() === address)
          socket.on("framereceived", ({ payload }) => {
            if (Buffer.isBuffer(payload)) receive(payload);
          });
      });
      if (name === "1103") await prepare1103(context, receive);
      await page.goto("/match", { waitUntil: "domcontentloaded" });
      await page.getByTestId("match-mode-classic").click();
      await page.getByTestId("classic-" + name).click();
      await expect(page.getByTestId("match-modal-server-address")).toHaveValue(
        address,
      );
      const room = "nr" + Date.now().toString(36);
      const password = page.getByTestId("match-modal-password");
      await page.getByTestId("match-modal-player").fill("neos-" + name);
      await password.fill(room);
      if (advanced) {
        await page.getByTestId("match-advanced-toggle").click();
        await page.getByTestId("match-advanced-time-limit").fill("10");
        await expect(password).toHaveValue("TM10#" + room);
        await page.getByTestId("match-advanced-mode").click();
        await page
          .locator(".neos-select-item-option")
          .filter({ hasText: "比赛模式" })
          .click();
      }
      await expect(password).toHaveValue(advanced ? "M,TM10#" + room : room);
      await page.getByTestId("match-modal-join").click();
      await expect(page).toHaveURL(/\/waitroom/, { timeout: 45000 });
      expect(reply).toMatchObject({
        mode: advanced ? 1 : 0,
        time_limit: advanced ? 600 : seconds,
        lflist,
      });
    });
  }
}
